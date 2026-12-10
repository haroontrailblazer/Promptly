import { buildLocalMessages, cleanLocalOutput, tokenBudgetFor } from '../localai/prompting';
import { DEFAULT_LOCAL_STATUS, LOCAL_MODEL_CACHE, applyLoaderEvent } from '../localai/model';
import type { OffscreenRequest, OffscreenResponse } from '../shared/messages';
import { updateLocalStatus } from '../shared/localStatus';
import { patchSettings } from '../shared/storage';

/*
 * The model runs in an offscreen document (a hidden extension page), not in
 * this service worker: a page keeps the WebGPU device and the loaded weights
 * alive between requests, and a long first download cannot be cut short by
 * the worker's idle shutdown.
 */
const OFFSCREEN_PATH = 'src/offscreen/offscreen.html';

let creating: Promise<void> | null = null;

async function offscreenIsOpen(): Promise<boolean> {
  const existing = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
  });
  return existing.length > 0;
}

export async function ensureOffscreen(): Promise<void> {
  if (await offscreenIsOpen()) return;
  creating ??= chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'Runs the on-device Local AI model (WebGPU) for prompt rewrites.',
    })
    .finally(() => {
      creating = null;
    });
  await creating;
}

export async function sendToOffscreen(req: OffscreenRequest): Promise<OffscreenResponse> {
  await ensureOffscreen();
  const res = (await chrome.runtime.sendMessage(req)) as OffscreenResponse | undefined;
  if (!res) throw new Error('Local AI is not responding. Try again.');
  return res;
}

/** Rewrite a prompt with the in-browser model. */
export async function localModelImprove(prompt: string, instruction?: string): Promise<string> {
  const res = await sendToOffscreen({
    target: 'offscreen',
    type: 'GENERATE',
    messages: buildLocalMessages(prompt, instruction),
    maxNewTokens: tokenBudgetFor(prompt),
  });
  if (!res.ok) throw new Error(res.error);
  const text = cleanLocalOutput(res.text ?? '');
  if (!text) throw new Error('Local AI returned no usable rewrite.');
  return text;
}

/**
 * Turn Local AI on and fetch + load the model. Progress arrives separately as
 * LOCAL_MODEL_EVENT messages; this resolves when the load finishes or fails.
 */
export async function startLocalModelDownload(): Promise<void> {
  await patchSettings({ localModelEnabled: true });
  await updateLocalStatus((s) =>
    s.phase === 'ready'
      ? s
      : {
          ...s,
          phase: s.downloaded ? 'loading' : 'downloading',
          loaded: 0,
          total: 0,
          error: undefined,
        },
  );
  try {
    const res = await sendToOffscreen({ target: 'offscreen', type: 'LOAD' });
    if (!res.ok) throw new Error(res.error);
    if (res.device) {
      const device = res.device;
      await updateLocalStatus((s) => applyLoaderEvent(s, { kind: 'ready', device }));
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Local AI failed to load.';
    await updateLocalStatus((s) => applyLoaderEvent(s, { kind: 'error', message }));
  }
}

/** Turn Local AI off, free the model and delete its cached weights. */
export async function removeLocalModel(): Promise<void> {
  await patchSettings({ localModelEnabled: false });
  if (await offscreenIsOpen()) await chrome.offscreen.closeDocument();
  await caches.delete(LOCAL_MODEL_CACHE);
  await updateLocalStatus(() => ({ ...DEFAULT_LOCAL_STATUS }));
}
