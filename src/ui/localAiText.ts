import { LOCAL_MODEL, type LocalModelStatus } from '../localai/model';

export const downloadPercent = (s: LocalModelStatus) =>
  s.total > 0 ? Math.min(100, Math.round((s.loaded / s.total) * 100)) : 0;

/** One-line Local AI status, used under the "Local AI" title. */
export function localDetail(status: LocalModelStatus, enabled: boolean): string {
  switch (status.phase) {
    case 'absent':
      return `Not installed · ${LOCAL_MODEL.downloadMB} MB download`;
    case 'downloading':
      return `Downloading · ${downloadPercent(status)}%`;
    case 'loading':
      return 'Loading the model…';
    case 'ready':
      if (!enabled) return 'Downloaded · turned off';
      return status.device === 'wasm'
        ? 'Ready · runs on your CPU (slower)'
        : 'Ready · runs on your GPU';
    case 'error':
      return status.error ?? 'Local AI failed to load.';
  }
}
