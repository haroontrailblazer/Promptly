import type { ByteProgress, LocalDevice } from './model';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** A loaded model: Transformers.js in production, a fake in tests. */
export interface ModelRunner {
  device: LocalDevice;
  generate(messages: ChatMessage[], maxNewTokens: number): Promise<string>;
  dispose(): Promise<void>;
}

export type ProgressFn = (p: ByteProgress) => void;

export interface EngineOptions {
  load: (onProgress: ProgressFn) => Promise<ModelRunner>;
  /** Free GPU/RAM after this long without a request. */
  idleMs: number;
}

/**
 * Owns the model's lifecycle: one shared load for concurrent callers, one
 * generation at a time, and unloading after idling so a 350M model is not
 * pinned in GPU memory while the user isn't improving prompts.
 */
export function createEngine({ load, idleMs }: EngineOptions) {
  let runner: Promise<ModelRunner> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<ProgressFn>();

  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const current = runner;
      runner = null;
      void current?.then((r) => r.dispose()).catch(() => undefined);
    }, idleMs);
  };

  function ensureLoaded(onProgress?: ProgressFn): Promise<ModelRunner> {
    if (onProgress) listeners.add(onProgress);
    if (!runner) {
      const attempt = load((p) => listeners.forEach((l) => l(p)));
      runner = attempt;
      attempt.catch(() => {
        if (runner === attempt) runner = null; // let the next call retry
      });
    }
    const pending = runner;
    return pending.finally(() => {
      if (onProgress) listeners.delete(onProgress);
    });
  }

  function generate(messages: ChatMessage[], maxNewTokens: number): Promise<string> {
    clearTimeout(idleTimer);
    const run = queue.then(async () => {
      const model = await ensureLoaded();
      try {
        return await model.generate(messages, maxNewTokens);
      } finally {
        armIdle();
      }
    });
    queue = run.catch(() => undefined);
    return run;
  }

  return { ensureLoaded, generate };
}
