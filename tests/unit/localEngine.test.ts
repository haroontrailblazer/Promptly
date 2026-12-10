import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEngine, type ModelRunner } from '../../src/localai/engine';
import { applyLoaderEvent, settleStatusOnStartup } from '../../src/localai/model';

function fakeRunner(reply = 'rewritten'): ModelRunner & { disposed: number } {
  const runner = {
    disposed: 0,
    device: 'webgpu' as const,
    generate: vi.fn(async () => reply),
    dispose: async () => {
      runner.disposed++;
    },
  };
  return runner;
}

describe('createEngine', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('loads the model once for concurrent requests', async () => {
    const runner = fakeRunner();
    const load = vi.fn(async () => runner);
    const engine = createEngine({ load, idleMs: 60_000 });
    const [a, b] = await Promise.all([
      engine.generate([{ role: 'user', content: 'x' }], 64),
      engine.generate([{ role: 'user', content: 'y' }], 64),
    ]);
    expect([a, b]).toEqual(['rewritten', 'rewritten']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('forwards download progress from the loader', async () => {
    const seen: number[] = [];
    const engine = createEngine({
      load: async (onProgress) => {
        onProgress({ loaded: 50, total: 100 });
        return fakeRunner();
      },
      idleMs: 60_000,
    });
    await engine.ensureLoaded((p) => seen.push(p.loaded));
    expect(seen).toEqual([50]);
  });

  it('frees the model after sitting idle and reloads on the next request', async () => {
    const first = fakeRunner();
    const load = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(fakeRunner('again'));
    const engine = createEngine({ load, idleMs: 1000 });
    await engine.generate([{ role: 'user', content: 'x' }], 64);
    await vi.advanceTimersByTimeAsync(1001);
    expect(first.disposed).toBe(1);
    expect(await engine.generate([{ role: 'user', content: 'x' }], 64)).toBe('again');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not unload while requests keep arriving', async () => {
    const runner = fakeRunner();
    const engine = createEngine({ load: async () => runner, idleMs: 1000 });
    await engine.generate([{ role: 'user', content: 'x' }], 64);
    await vi.advanceTimersByTimeAsync(700);
    await engine.generate([{ role: 'user', content: 'x' }], 64);
    await vi.advanceTimersByTimeAsync(700);
    expect(runner.disposed).toBe(0);
  });

  it('retries loading after a failed load instead of caching the failure', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(fakeRunner('recovered'));
    const engine = createEngine({ load, idleMs: 60_000 });
    await expect(engine.generate([{ role: 'user', content: 'x' }], 64)).rejects.toThrow(
      'network down',
    );
    expect(await engine.generate([{ role: 'user', content: 'x' }], 64)).toBe('recovered');
  });

  it('runs one generation at a time on the shared model', async () => {
    let active = 0;
    let maxActive = 0;
    const runner: ModelRunner = {
      device: 'webgpu',
      generate: async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 10));
        active--;
        return 'ok';
      },
      dispose: async () => undefined,
    };
    const engine = createEngine({ load: async () => runner, idleMs: 60_000 });
    const all = Promise.all([
      engine.generate([{ role: 'user', content: 'a' }], 8),
      engine.generate([{ role: 'user', content: 'b' }], 8),
    ]);
    await vi.advanceTimersByTimeAsync(50);
    await all;
    expect(maxActive).toBe(1);
  });
});

describe('applyLoaderEvent', () => {
  const absent = { phase: 'absent', downloaded: false, loaded: 0, total: 0 } as const;

  it('shows a first-time fetch as downloading with byte counts', () => {
    expect(applyLoaderEvent(absent, { kind: 'progress', loaded: 25, total: 255 })).toMatchObject({
      phase: 'downloading',
      loaded: 25,
      total: 255,
    });
  });

  it('shows a cached model as loading, not downloading', () => {
    const cached = { ...absent, phase: 'ready', downloaded: true } as const;
    expect(applyLoaderEvent(cached, { kind: 'progress', loaded: 25, total: 255 }).phase).toBe(
      'loading',
    );
  });

  it('marks the model downloaded and records the device once ready', () => {
    const failed = { ...absent, phase: 'error', error: 'boom' } as const;
    const next = applyLoaderEvent(failed, { kind: 'ready', device: 'wasm' });
    expect(next).toMatchObject({ phase: 'ready', downloaded: true, device: 'wasm' });
    expect(next.error).toBeUndefined();
  });

  it('keeps an already-downloaded model on disk when a load fails', () => {
    const cached = { ...absent, phase: 'loading', downloaded: true } as const;
    expect(applyLoaderEvent(cached, { kind: 'error', message: 'GPU lost' })).toMatchObject({
      phase: 'error',
      downloaded: true,
      error: 'GPU lost',
    });
  });
});

describe('settleStatusOnStartup', () => {
  it('treats an interrupted download as not downloaded', () => {
    expect(
      settleStatusOnStartup({ phase: 'downloading', downloaded: false, loaded: 10, total: 100 }),
    ).toMatchObject({ phase: 'absent', downloaded: false });
  });

  it('keeps a downloaded model ready across browser restarts', () => {
    expect(
      settleStatusOnStartup({ phase: 'loading', downloaded: true, loaded: 0, total: 0 }),
    ).toMatchObject({ phase: 'ready', downloaded: true });
  });

  it('leaves a settled status untouched', () => {
    const ready = { phase: 'ready', downloaded: true, loaded: 0, total: 0 } as const;
    expect(settleStatusOnStartup(ready)).toEqual(ready);
  });
});
