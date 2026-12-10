import { beforeEach, describe, expect, it } from 'vitest';
import { makeChromeStub } from './setup';
import {
  getLocalStatus,
  onLocalStatusChanged,
  updateLocalStatus,
} from '../../src/shared/localStatus';

beforeEach(() => {
  globalThis.chrome = makeChromeStub() as unknown as typeof chrome;
});

describe('local model status store', () => {
  it('reads as not downloaded before anything was stored', async () => {
    expect(await getLocalStatus()).toEqual({
      phase: 'absent',
      downloaded: false,
      loaded: 0,
      total: 0,
    });
  });

  it('applies an update to the stored status and returns the result', async () => {
    const next = await updateLocalStatus((s) => ({ ...s, phase: 'ready', downloaded: true }));
    expect(next.phase).toBe('ready');
    expect((await getLocalStatus()).downloaded).toBe(true);
  });

  it('tells listeners in other pages about changes', async () => {
    const seen: string[] = [];
    onLocalStatusChanged((s) => seen.push(s.phase));
    await updateLocalStatus((s) => ({ ...s, phase: 'downloading' }));
    expect(seen).toEqual(['downloading']);
  });
});
