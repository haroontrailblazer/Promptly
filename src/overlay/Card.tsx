import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useOverlayStore, type ImproveState, type PanelTab } from './store';
import { COMPONENT_LABELS } from '../scorer';
import { analyzePrompt } from '../analyzer';
import { getEditorText } from '../content/editor';
import { DiffView } from './DiffView';
import { AccountView, LibraryView } from './Library';
import { LocalAiControl } from '../ui/LocalAiControl';
import { ArrowRightIcon, CheckIcon, CloseIcon, PMark, UserIcon } from '../ui/icons';
import { bandOf, breakdownHint, scoreLift } from './insights';
import { placeDraggedPanel, viewportSize } from './placement';
import type { Component, Severity } from '../shared/types';

const TABS: { id: PanelTab; label: string }[] = [
  { id: 'improve', label: 'Improve' },
  { id: 'refine', label: 'Refine' },
  { id: 'breakdown', label: 'Breakdown' },
  { id: 'library', label: 'Library' },
];

const SOURCE_LABEL: Record<NonNullable<ImproveState['source']>, string> = {
  local: 'Local AI',
  anthropic: 'Claude',
  openai: 'OpenAI',
  ollama: 'Ollama',
  builtin: 'Built-in rules',
};

const SEVERITY_DOT: Record<Severity, string> = {
  high: 'pl-dot-low',
  warn: 'pl-dot-mid',
  info: 'pl-dot-accent',
};

function ProgressSteps() {
  const platform = useOverlayStore((s) => s.analysis?.platform);
  const cloud = useOverlayStore((s) => s.settings.cloudEnabled);
  const steps = [
    'Reading your prompt',
    `Optimising for ${platform?.name ?? 'this assistant'}`,
    platform?.kind === 'agent' ? 'Adding targets and acceptance criteria' : 'Resolving ambiguities',
    'Applying best practices',
    'Polishing',
  ];
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setCurrent((v) => Math.min(v + 1, steps.length - 1)), 600);
    return () => window.clearInterval(t);
  }, [steps.length]);
  const pct = Math.round(((current + 0.5) / steps.length) * 100);

  return (
    <div className="pl-loading" aria-live="polite">
      <span className="pl-eyebrow">Improving your prompt</span>
      <ol className="pl-steps">
        {steps.map((s, i) => {
          const state = i < current ? 'done' : i === current ? 'current' : 'todo';
          return (
            <li className={`pl-step pl-step-${state}`} key={s}>
              <span className="pl-step-mark" aria-hidden="true">
                {state === 'done' ? <CheckIcon size={11} /> : <span />}
              </span>
              {s}
            </li>
          );
        })}
      </ol>
      <span className="pl-progress pl-progress-thin">
        <span className="pl-progress-fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="pl-caption">
        {cloud ? 'Using your AI provider with your API key' : 'Running on this device'}
      </span>
    </div>
  );
}

/** Offer (or show the progress of) Local AI when rewrites lack an AI engine. */
function LocalAiOffer() {
  const { settings, localStatus, downloadLocalModel, startImprove, improve } = useOverlayStore();
  const busy = localStatus.phase === 'downloading' || localStatus.phase === 'loading';
  const ready = settings.localModelEnabled && localStatus.phase === 'ready';
  if (ready && improve.source !== 'builtin') return null;
  if (settings.cloudEnabled || settings.ollamaEnabled) return null;

  if (ready || (localStatus.downloaded && !busy && localStatus.phase !== 'error')) {
    return (
      <div className="pl-ai-card">
        <span className="pl-caption">
          {ready ? 'Local AI is ready on this device.' : 'Local AI is downloaded but turned off.'}
        </span>
        <button
          className="pl-btn pl-btn-accent pl-btn-sm"
          onClick={ready ? () => void startImprove() : downloadLocalModel}
        >
          {ready ? 'Rewrite with Local AI' : 'Turn on'}
        </button>
      </div>
    );
  }
  return (
    <LocalAiControl
      status={
        busy || localStatus.phase === 'error' ? localStatus : { ...localStatus, phase: 'absent' }
      }
      enabled={settings.localModelEnabled}
      onDownload={downloadLocalModel}
    />
  );
}

export function Card({
  style,
  grows = 'down',
}: {
  style: CSSProperties;
  /** Which way the panel grows from its pinned edge (sets the entry motion). */
  grows?: 'up' | 'down';
}) {
  const {
    analysis,
    editor,
    improve,
    tab,
    account,
    localStatus,
    setTab,
    closePanel,
    setPanelPos,
    startImprove,
    refine,
    acceptImprove,
    dismissImprove,
  } = useOverlayStore();
  const [instruction, setInstruction] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copyImproved = () => {
    navigator.clipboard
      .writeText(improve.text ?? '')
      .then(() => setCopyState('copied'))
      .catch(() => setCopyState('failed'));
    window.setTimeout(() => setCopyState('idle'), 1600);
  };

  const original = editor ? getEditorText(editor) : '';
  const hasResult = improve.status !== 'idle' && improve.text !== undefined;
  const unchanged = hasResult && (improve.text ?? '').trim() === original.trim();
  const score = analysis?.score.overall ?? null;
  const band = score === null ? null : bandOf(score);
  const modelBusy = localStatus.phase === 'downloading' || localStatus.phase === 'loading';

  // Score the rewrite with the same rules, to show how much it helps.
  const platform = analysis?.platform;
  const improvedScore = useMemo(() => {
    if (!improve.text?.trim()) return null;
    try {
      return analyzePrompt(improve.text, platform).score.overall;
    } catch {
      return null;
    }
  }, [improve.text, platform]);
  const lift =
    hasResult && !unchanged && score !== null && improvedScore !== null
      ? scoreLift(score, improvedScore)
      : null;

  const selectTab = (t: PanelTab) => {
    setTab(t);
    if (t === 'improve' && improve.status === 'idle') void startImprove();
  };

  // The header drags the panel (buttons excluded); it can't leave the window.
  const onHeaderDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const panel = (e.currentTarget as HTMLElement).closest('.pl-card') as HTMLElement;
    const rect = panel.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    const move = (ev: PointerEvent) => {
      const p = placeDraggedPanel(
        { x: ev.clientX - dx, y: ev.clientY - dy },
        rect.width,
        viewportSize(),
      );
      setPanelPos({ x: p.left, y: p.top });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };

  const emptyState = (
    <div className="pl-empty-state">
      <span className="pl-empty-mark">
        <PMark size={18} />
      </span>
      <b>No prompt found</b>
      <span>Start writing your prompt, then press Improve.</span>
    </div>
  );

  const showSource = hasResult && improve.status !== 'loading' && !unchanged && improve.source;

  const resultView = (
    <>
      {improve.status === 'loading' && <ProgressSteps />}
      {improve.status === 'loading' && modelBusy && <LocalAiOffer />}
      {showSource && (
        <div className="pl-source">
          <span className="pl-eyebrow">Suggested rewrite</span>
          <span className={`pl-chip ${improve.source === 'builtin' ? '' : 'pl-chip-accent'}`}>
            {SOURCE_LABEL[improve.source!]}
          </span>
        </div>
      )}
      {showSource && lift && (
        <div className="pl-lift">
          <span className={`pl-chip pl-chip-${bandOf(lift.before).band}`}>{lift.before}</span>
          <span className="pl-lift-arrow" aria-label="becomes">
            <ArrowRightIcon size={13} />
          </span>
          <span className={`pl-chip pl-chip-${bandOf(lift.after).band}`}>
            {lift.after} · {bandOf(lift.after).label}
          </span>
          <span className="pl-caption">after this rewrite</span>
        </div>
      )}
      {hasResult &&
        (unchanged ? (
          <div className="pl-empty">Your prompt is already strong. Nothing to change.</div>
        ) : (
          <DiffView original={original} improved={improve.text ?? ''} />
        ))}
      {improve.error && <div className="pl-error">{improve.error}</div>}
      {improve.note && !unchanged && <div className="pl-note">{improve.note}</div>}
      {improve.status !== 'loading' && improve.source === 'builtin' && <LocalAiOffer />}
    </>
  );

  const showFooter = (tab === 'improve' || tab === 'refine') && hasResult;

  return (
    <div
      className={`pl-card pl-grow-${grows}`}
      style={style}
      role="dialog"
      aria-label="Promptly"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          closePanel();
        }
      }}
    >
      <div className="pl-panel-head" onPointerDown={onHeaderDown}>
        <div className="pl-seg pl-tabs" role="tablist" aria-label="Promptly panel">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={`pl-seg-item pl-tab${tab === t.id ? ' pl-tab-active' : ''}`}
              onClick={() => selectTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="pl-head-right">
          <button
            className={`pl-btn pl-btn-ghost pl-icon-btn pl-account${tab === 'account' ? ' pl-tab-active' : ''}`}
            data-tip={account ? `Signed in as ${account}` : 'Sign in to sync your library'}
            data-tip-align="end"
            onClick={() => setTab('account')}
          >
            {account ? (
              <span className="pl-avatar">{account[0].toUpperCase()}</span>
            ) : (
              <>
                <UserIcon size={16} />
                <span className="pl-sr">Sign in</span>
              </>
            )}
          </button>
          <button
            className="pl-btn pl-btn-ghost pl-icon-btn pl-close"
            data-tip="Close · Esc"
            data-tip-align="end"
            aria-label="Close Promptly panel"
            onClick={closePanel}
          >
            <CloseIcon size={16} />
          </button>
        </div>
      </div>

      <div className="pl-panel-body">
        <div className="pl-panel-inner">
          {tab === 'improve' &&
            (!analysis ? (
              emptyState
            ) : improve.status === 'idle' ? (
              <div className="pl-empty-state">
                <span className="pl-empty-mark">
                  <PMark size={18} />
                </span>
                <b>Ready to improve</b>
                <span>Rewrite this prompt with structure, role and constraints.</span>
                <button
                  className="pl-btn pl-btn-primary pl-accept pl-run"
                  onClick={() => void startImprove()}
                >
                  Improve now
                </button>
              </div>
            ) : (
              resultView
            ))}

          {tab === 'refine' && (
            <>
              {original.trim() ? (
                <>
                  <textarea
                    className="pl-textarea pl-refine-input"
                    placeholder="Tell Promptly how to change this prompt, e.g. make it formal, add examples, shorten it…"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                  />
                  <div className="pl-actions">
                    <button
                      className="pl-btn pl-btn-accent pl-accept pl-refine-btn"
                      onClick={() => void refine(instruction)}
                    >
                      Refine
                    </button>
                  </div>
                </>
              ) : (
                emptyState
              )}
              {resultView}
              {improve.status === 'error' && !improve.text && <LocalAiOffer />}
            </>
          )}

          {tab === 'breakdown' &&
            (analysis && score !== null && band ? (
              <>
                <div className="pl-score-card">
                  <div className="pl-score-big">
                    <span className={`pl-score-value pl-text-${band.band}`}>{score}</span>
                    <small>/ 100</small>
                    <span className={`pl-chip pl-band pl-chip-${band.band}`}>{band.label}</span>
                  </div>
                  <span className="pl-progress pl-meter">
                    <span
                      className={`pl-progress-fill pl-fill-${band.band}`}
                      style={{ width: `${score}%` }}
                    />
                  </span>
                  <span className="pl-caption">
                    {breakdownHint(analysis.score.components, score)}
                  </span>
                </div>
                <div className="pl-bars">
                  {(Object.entries(COMPONENT_LABELS) as [Component, string][]).map(
                    ([key, label]) => {
                      const value = analysis.score.components[key];
                      return (
                        <div className="pl-bar-row" key={key}>
                          <span className="pl-bar-label">{label}</span>
                          <span className="pl-progress pl-bar">
                            <span
                              className={`pl-progress-fill pl-bar-fill pl-fill-${bandOf(value).band}`}
                              style={{ width: `${value}%` }}
                            />
                          </span>
                          <span className="pl-bar-num">{value}</span>
                        </div>
                      );
                    },
                  )}
                </div>
                {analysis.findings.length > 0 && (
                  <div className="pl-suggestions">
                    <span className="pl-eyebrow">Suggestions</span>
                    {analysis.findings.map((f) => (
                      <div className={`pl-suggestion pl-sev-${f.severity}`} key={f.checkId}>
                        <span className={`pl-dot ${SEVERITY_DOT[f.severity]}`} aria-hidden="true" />
                        <div>
                          <b>{f.message}</b>
                          <span>{f.suggestion}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {analysis.findings.length === 0 && (
                  <div className="pl-empty">Looks great. Nothing to suggest.</div>
                )}
              </>
            ) : (
              emptyState
            ))}

          {tab === 'library' && <LibraryView />}
          {tab === 'account' && <AccountView />}
        </div>
      </div>

      {showFooter && (
        <div className="pl-panel-foot pl-actions">
          <button className="pl-btn pl-btn-ghost pl-dismiss" onClick={dismissImprove}>
            Dismiss
          </button>
          {!unchanged && (
            <>
              <button className="pl-btn pl-btn-secondary pl-copy" onClick={copyImproved}>
                {copyState === 'copied'
                  ? 'Copied ✓'
                  : copyState === 'failed'
                    ? 'Copy failed'
                    : 'Copy'}
              </button>
              <button className="pl-btn pl-btn-primary pl-accept" onClick={acceptImprove}>
                Accept
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
