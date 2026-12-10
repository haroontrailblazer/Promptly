import { DEFAULT_LOCAL_STATUS, type LocalModelStatus } from '../localai/model';

const KEY = 'localModel';

export async function getLocalStatus(): Promise<LocalModelStatus> {
  const res = await chrome.storage.local.get(KEY);
  return { ...DEFAULT_LOCAL_STATUS, ...(res[KEY] as Partial<LocalModelStatus> | undefined) };
}

// Updates are serialized so rapid progress events can't overwrite each other.
let chain: Promise<unknown> = Promise.resolve();

export function updateLocalStatus(
  fn: (s: LocalModelStatus) => LocalModelStatus,
): Promise<LocalModelStatus> {
  const run = chain.then(async () => {
    const next = fn(await getLocalStatus());
    await chrome.storage.local.set({ [KEY]: next });
    return next;
  });
  chain = run.catch(() => undefined);
  return run;
}

export function onLocalStatusChanged(cb: (s: LocalModelStatus) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) {
      cb({ ...DEFAULT_LOCAL_STATUS, ...(changes[KEY].newValue as Partial<LocalModelStatus>) });
    }
  });
}
