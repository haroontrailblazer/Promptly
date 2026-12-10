/**
 * Promptly's built-in local model: LFM2.5-350M by Liquid AI, run in the
 * browser with Transformers.js on WebGPU (WASM/CPU fallback). Picked for the
 * best instruction-following of any sub-1B model (IFEval 77.0 vs 59.9 for
 * Qwen3.5-0.8B and 63.5 for Gemma 3 1B, per Liquid's model card) at a
 * ~255 MB 4-bit download.
 */
export const LOCAL_MODEL = {
  repo: 'onnx-community/LFM2.5-350M-ONNX',
  name: 'LFM2.5 350M',
  vendor: 'Liquid AI',
  license: 'LFM Open License v1.0',
  /** q4f16 on GPUs with shader-f16, else q4. Sizes are the weights files. */
  dtypeF16: 'q4f16',
  dtypeFallback: 'q4',
  downloadMB: 255,
} as const;

/** Transformers.js's Cache Storage bucket (extension origin) for the weights. */
export const LOCAL_MODEL_CACHE = 'transformers-cache';

export type LocalDevice = 'webgpu' | 'wasm';

export interface LocalModelStatus {
  /** absent: not on disk · downloading/loading: in progress · ready · error */
  phase: 'absent' | 'downloading' | 'loading' | 'ready' | 'error';
  /** The weights are in the browser cache (survives restarts). */
  downloaded: boolean;
  loaded: number;
  total: number;
  device?: LocalDevice;
  error?: string;
}

export const DEFAULT_LOCAL_STATUS: LocalModelStatus = {
  phase: 'absent',
  downloaded: false,
  loaded: 0,
  total: 0,
};

/** What the offscreen model host reports while loading. */
export type LoaderEvent =
  | { kind: 'progress'; loaded: number; total: number }
  | { kind: 'ready'; device: LocalDevice }
  | { kind: 'error'; message: string };

export interface ByteProgress {
  loaded: number;
  total: number;
}

export function applyLoaderEvent(status: LocalModelStatus, event: LoaderEvent): LocalModelStatus {
  switch (event.kind) {
    case 'progress':
      return {
        ...status,
        phase: status.downloaded ? 'loading' : 'downloading',
        loaded: event.loaded,
        total: event.total,
        error: undefined,
      };
    case 'ready':
      return {
        phase: 'ready',
        downloaded: true,
        loaded: 0,
        total: 0,
        device: event.device,
      };
    case 'error':
      return { ...status, phase: 'error', error: event.message };
  }
}

/** A browser restart kills any in-flight load; settle the stored status. */
export function settleStatusOnStartup(status: LocalModelStatus): LocalModelStatus {
  if (status.phase !== 'downloading' && status.phase !== 'loading') return status;
  return status.downloaded
    ? { ...status, phase: 'ready', loaded: 0, total: 0 }
    : { ...DEFAULT_LOCAL_STATUS };
}
