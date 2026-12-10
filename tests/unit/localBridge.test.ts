import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  localModelImprove,
  removeLocalModel,
  startLocalModelDownload,
} from '../../src/background/localModel';
import { getLocalStatus, updateLocalStatus } from '../../src/shared/localStatus';
import { getSettings, patchSettings } from '../../src/shared/storage';
import { makeChromeStub } from './setup';

type Reply = { ok: true; text?: string } | { ok: false; error: string };

function installOffscreenStub(reply: Reply, { startOpen = false } = {}) {
  let open = startOpen;
  const createDocument = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 5)); // creation is async in Chrome
    open = true;
  });
  const closeDocument = vi.fn(async () => {
    open = false;
  });
  const sendMessage = vi.fn<(msg: unknown) => Promise<Reply>>(async () => reply);
  const stub = makeChromeStub();
  globalThis.chrome = {
    ...stub,
    offscreen: { createDocument, closeDocument, Reason: { WORKERS: 'WORKERS' } },
    runtime: {
      ...stub.runtime,
      sendMessage,
      getURL: (p: string) => `chrome-extension://abc/${p}`,
      getContexts: vi.fn(async () => (open ? [{ contextType: 'OFFSCREEN_DOCUMENT' }] : [])),
      ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
    },
  } as unknown as typeof chrome;
  const cacheDelete = vi.fn(async () => true);
  vi.stubGlobal('caches', { delete: cacheDelete });
  return { createDocument, closeDocument, sendMessage, cacheDelete };
}

describe('startLocalModelDownload', () => {
  it('turns Local AI on, shows the download as started, and asks the host to load', async () => {
    const { sendMessage } = installOffscreenStub({ ok: true });
    await startLocalModelDownload();
    expect((await getSettings()).localModelEnabled).toBe(true);
    expect((await getLocalStatus()).phase).toBe('downloading');
    expect(sendMessage).toHaveBeenCalledWith({ target: 'offscreen', type: 'LOAD' });
  });

  it('shows a cached model as loading rather than re-downloading', async () => {
    installOffscreenStub({ ok: true });
    await updateLocalStatus((s) => ({ ...s, phase: 'error', downloaded: true }));
    await startLocalModelDownload();
    expect((await getLocalStatus()).phase).toBe('loading');
  });

  it('records the error when the host cannot load the model', async () => {
    installOffscreenStub({ ok: false, error: 'Not enough GPU memory' });
    await startLocalModelDownload();
    expect(await getLocalStatus()).toMatchObject({
      phase: 'error',
      error: 'Not enough GPU memory',
    });
  });
});

describe('removeLocalModel', () => {
  it('deletes the cached weights, closes the host and turns Local AI off', async () => {
    const { closeDocument, cacheDelete } = installOffscreenStub({ ok: true }, { startOpen: true });
    await patchSettings({ localModelEnabled: true });
    await updateLocalStatus((s) => ({ ...s, phase: 'ready', downloaded: true, device: 'webgpu' }));
    await removeLocalModel();
    expect(cacheDelete).toHaveBeenCalledWith('transformers-cache');
    expect(closeDocument).toHaveBeenCalledTimes(1);
    expect((await getSettings()).localModelEnabled).toBe(false);
    expect(await getLocalStatus()).toEqual({
      phase: 'absent',
      downloaded: false,
      loaded: 0,
      total: 0,
    });
  });

  it('does not open a host just to close it', async () => {
    const { createDocument, closeDocument } = installOffscreenStub({ ok: true });
    await removeLocalModel();
    expect(createDocument).not.toHaveBeenCalled();
    expect(closeDocument).not.toHaveBeenCalled();
  });
});

describe('localModelImprove', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('opens the hidden model host once, even for simultaneous requests', async () => {
    const { createDocument } = installOffscreenStub({ ok: true, text: 'Write a haiku.' });
    await Promise.all([localModelImprove('a'), localModelImprove('b')]);
    await localModelImprove('c');
    expect(createDocument).toHaveBeenCalledTimes(1);
  });

  it('sends the chat turns to the model host and returns the cleaned rewrite', async () => {
    const { sendMessage } = installOffscreenStub({
      ok: true,
      text: 'Here is the improved prompt:\nWrite a haiku about rain.',
    });
    const out = await localModelImprove('haiku rain', 'make it sad');
    expect(out).toBe('Write a haiku about rain.');
    const msg = sendMessage.mock.calls[0][0] as unknown as {
      target: string;
      type: string;
      messages: { role: string; content: string }[];
      maxNewTokens: number;
    };
    expect(msg.target).toBe('offscreen');
    expect(msg.type).toBe('GENERATE');
    expect(msg.messages.at(-1)?.content).toContain('haiku rain');
    expect(msg.messages.at(-1)?.content).toContain('make it sad');
    expect(msg.maxNewTokens).toBeGreaterThan(0);
  });

  it("surfaces the model host's error", async () => {
    installOffscreenStub({ ok: false, error: 'WebGPU device lost' });
    await expect(localModelImprove('x')).rejects.toThrow('WebGPU device lost');
  });

  it('rejects output with nothing usable in it', async () => {
    installOffscreenStub({ ok: true, text: 'Here is the improved prompt:' });
    await expect(localModelImprove('x')).rejects.toThrow(/no usable rewrite/i);
  });
});
