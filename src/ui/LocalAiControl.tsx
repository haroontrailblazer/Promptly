import { LOCAL_MODEL, type LocalModelStatus } from '../localai/model';
import { CpuIcon } from './icons';
import { downloadPercent, localDetail } from './localAiText';

const mb = (bytes: number) => Math.round(bytes / 1_000_000);

const DESCRIPTION = 'Rewrites prompts on this device. Nothing leaves your browser.';
const CREDIT = `${LOCAL_MODEL.name} · ${LOCAL_MODEL.vendor} · ${LOCAL_MODEL.license}`;

function StatusChip({ status }: { status: LocalModelStatus }) {
  switch (status.phase) {
    case 'downloading':
      return <span className="pl-chip pl-chip-accent">{downloadPercent(status)}%</span>;
    case 'loading':
      return <span className="pl-chip pl-chip-accent">Loading</span>;
    case 'ready':
      return <span className="pl-chip pl-chip-good">Ready</span>;
    case 'error':
      return <span className="pl-chip pl-chip-low">Failed</span>;
    default:
      return <span className="pl-chip">Off</span>;
  }
}

/**
 * Local AI status and actions, shared by the popup, the options page and the
 * in-page panel. `variant="row"` is the compact popup row (title, one-line
 * status, switch); `"card"` is the full card with a description.
 */
export function LocalAiControl({
  status,
  enabled,
  onDownload,
  onRemove,
  onToggle,
  variant = 'card',
}: {
  status: LocalModelStatus;
  enabled: boolean;
  onDownload: () => void;
  onRemove?: () => void;
  onToggle?: (on: boolean) => void;
  variant?: 'card' | 'row';
}) {
  const row = variant === 'row';
  const busy = status.phase === 'downloading' || status.phase === 'loading';
  const pct = downloadPercent(status);
  const showSwitch = onToggle && status.downloaded && !busy && status.phase !== 'error';

  return (
    <div className={`pl-local ${row ? 'pl-local-row' : 'pl-local-card'}`}>
      <div className="pl-local-head">
        <span className="pl-tile pl-tile-accent">
          <CpuIcon />
        </span>
        <div className="pl-local-title">
          <b>Local AI</b>
          <span>{row ? localDetail(status, enabled) : DESCRIPTION}</span>
        </div>
        {showSwitch ? (
          <input
            type="checkbox"
            role="switch"
            className="pl-switch"
            aria-label="Use Local AI for rewrites"
            checked={enabled}
            onChange={(e) => onToggle(e.target.checked)}
          />
        ) : (
          !row && <StatusChip status={status} />
        )}
      </div>

      {status.phase === 'absent' && (
        <button
          className="pl-btn pl-btn-accent pl-btn-block pl-local-download"
          onClick={onDownload}
        >
          Download Local AI · {LOCAL_MODEL.downloadMB} MB
        </button>
      )}

      {status.phase === 'downloading' && (
        <div className="pl-local-progress" aria-live="polite">
          <span
            className="pl-progress"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className="pl-progress-fill" style={{ width: `${pct}%` }} />
          </span>
          <span className="pl-local-meta">
            <span>
              {status.total > 0 ? `${mb(status.loaded)} of ${mb(status.total)} MB` : 'Starting…'}
            </span>
            <span>Built-in rules work meanwhile</span>
          </span>
        </div>
      )}

      {status.phase === 'loading' && (
        <div className="pl-local-progress" aria-live="polite">
          <span className="pl-progress pl-progress-indeterminate">
            <span className="pl-progress-fill" />
          </span>
          <span className="pl-local-meta">
            <span>Loading the model…</span>
          </span>
        </div>
      )}

      {status.phase === 'ready' && !row && (
        <div className="pl-local-status">
          <span className={`pl-dot ${enabled ? 'pl-dot-good' : ''}`} />
          <span>
            {enabled
              ? status.device === 'wasm'
                ? 'Runs on your CPU (slower)'
                : 'Runs on your GPU (WebGPU)'
              : 'Downloaded · turned off'}
          </span>
          {onRemove && (
            <button className="pl-btn pl-btn-ghost pl-btn-sm pl-local-remove" onClick={onRemove}>
              Remove
            </button>
          )}
        </div>
      )}

      {status.phase === 'error' && (
        <>
          {!row && (
            <div className="pl-local-error">{status.error ?? 'Local AI failed to load.'}</div>
          )}
          <div className="pl-local-error-actions">
            <button className="pl-btn pl-btn-secondary pl-btn-sm" onClick={onDownload}>
              Try again
            </button>
          </div>
        </>
      )}

      {!row && status.phase !== 'error' && status.phase !== 'downloading' && (
        <span className="pl-local-credit">{CREDIT}</span>
      )}
    </div>
  );
}
