/*
 * Offscreen model host: a hidden extension page that runs Local AI
 * (LFM2.5-350M) with Transformers.js. The service worker opens it on demand
 * and talks to it with { target: 'offscreen' } messages.
 */
import { env, pipeline, type ProgressInfo } from '@huggingface/transformers';
import {
  createEngine,
  type ChatMessage,
  type ModelRunner,
  type ProgressFn,
} from '../localai/engine';
import { LOCAL_MODEL, LOCAL_MODEL_CACHE, type LocalDevice } from '../localai/model';
import type { BgRequest, OffscreenRequest, OffscreenResponse } from '../shared/messages';
// The same file ONNX Runtime's bundle references; Vite emits it once.
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

// MV3 forbids remote code. Transformers.js defaults ONNX Runtime to its CDN;
// point it at the WebAssembly packaged inside the extension instead (the JS
// glue is already bundled, so only the .wasm path is needed).
env.allowLocalModels = false;
env.useBrowserCache = true;
env.cacheKey = LOCAL_MODEL_CACHE;
const ortWasm = env.backends.onnx.wasm;
if (ortWasm) {
  ortWasm.wasmPaths = { wasm: new URL(ortWasmUrl, location.href).href };
  // Extension pages aren't cross-origin isolated, so WASM threads are off.
  ortWasm.numThreads = 1;
}

const IDLE_MS = 10 * 60_000;
const PROGRESS_EVERY_MS = 250;

const report = (msg: BgRequest) => void chrome.runtime.sendMessage(msg).catch(() => undefined);

// The slice of WebGPU we need, without pulling in @webgpu/types.
type MinimalGpu = { requestAdapter(): Promise<{ features: { has(f: string): boolean } } | null> };

async function pickDevice(): Promise<{ device: LocalDevice; dtype: 'q4f16' | 'q4' }> {
  try {
    const gpu = (navigator as Navigator & { gpu?: MinimalGpu }).gpu;
    const adapter = await gpu?.requestAdapter();
    if (adapter) {
      return {
        device: 'webgpu',
        dtype: adapter.features.has('shader-f16')
          ? LOCAL_MODEL.dtypeF16
          : LOCAL_MODEL.dtypeFallback,
      };
    }
  } catch {
    /* no usable GPU — fall back to CPU */
  }
  return { device: 'wasm', dtype: LOCAL_MODEL.dtypeFallback };
}

function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/fetch|network|Failed to load|ERR_/i.test(raw)) {
    return "Couldn't download the model. Check your connection and try again.";
  }
  if (/out of memory|OOM|allocation/i.test(raw)) {
    return 'Not enough memory to run Local AI on this device.';
  }
  return `Local AI failed: ${raw}`;
}

async function loadModel(onProgress: ProgressFn): Promise<ModelRunner> {
  const { device, dtype } = await pickDevice();
  let lastSent = 0;
  try {
    const generator = await pipeline('text-generation', LOCAL_MODEL.repo, {
      device,
      dtype,
      progress_callback: (info: ProgressInfo) => {
        if (info.status !== 'progress_total') return;
        onProgress({ loaded: info.loaded, total: info.total });
        const now = Date.now();
        if (now - lastSent < PROGRESS_EVERY_MS && info.loaded < info.total) return;
        lastSent = now;
        report({
          type: 'LOCAL_MODEL_EVENT',
          event: { kind: 'progress', loaded: info.loaded, total: info.total },
        });
      },
    });
    report({ type: 'LOCAL_MODEL_EVENT', event: { kind: 'ready', device } });
    return {
      device,
      async generate(messages: ChatMessage[], maxNewTokens: number) {
        const out = (await generator(messages, {
          max_new_tokens: maxNewTokens,
          do_sample: false,
          repetition_penalty: 1.05,
        })) as { generated_text: ChatMessage[] | string }[];
        const result = out[0]?.generated_text;
        return Array.isArray(result) ? (result.at(-1)?.content ?? '') : (result ?? '');
      },
      dispose: () => generator.dispose(),
    };
  } catch (e) {
    const message = friendlyError(e);
    report({ type: 'LOCAL_MODEL_EVENT', event: { kind: 'error', message } });
    throw new Error(message, { cause: e });
  }
}

const engine = createEngine({ load: loadModel, idleMs: IDLE_MS });

const reply = (sendResponse: (r: OffscreenResponse) => void, p: Promise<OffscreenResponse>) => {
  p.then(sendResponse).catch((e) =>
    sendResponse({ ok: false, error: e instanceof Error ? e.message : 'Local AI failed.' }),
  );
  return true; // async response
};

chrome.runtime.onMessage.addListener((msg: OffscreenRequest, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return; // not for us — let the worker answer
  switch (msg.type) {
    case 'LOAD':
      return reply(
        sendResponse,
        engine.ensureLoaded().then((r) => ({ ok: true, device: r.device })),
      );
    case 'GENERATE':
      return reply(
        sendResponse,
        engine.generate(msg.messages, msg.maxNewTokens).then((text) => ({ ok: true, text })),
      );
  }
});
