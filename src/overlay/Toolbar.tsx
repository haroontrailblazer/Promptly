import type { CSSProperties, Ref } from 'react';
import { useOverlayStore } from './store';
import { bandOf } from './insights';
import { BookOpenIcon, EllipsisIcon, PMark, SparklesIcon } from '../ui/icons';

export { PMark };

/** Glass pill docked to the composer. Tooltips open on `tipSide`. */
export function Toolbar({
  style,
  innerRef,
  tipSide = 'up',
}: {
  style: CSSProperties;
  innerRef?: Ref<HTMLDivElement>;
  tipSide?: 'up' | 'down';
}) {
  const { analysis, cardOpen, tab, openPanel, closePanel, startImprove } = useOverlayStore();
  const score = analysis?.score.overall ?? null;
  const band = score === null ? null : bandOf(score);
  const showing = (t: typeof tab) => cardOpen && tab === t;

  // Each button toggles its own view: a second click closes the panel.
  const toggle = (t: typeof tab) => (showing(t) ? closePanel() : openPanel(t));
  const improveNow = () => {
    openPanel('improve');
    void startImprove();
  };
  const openSettings = () =>
    void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }).catch(() => {});

  return (
    <div
      className={`pl-badge-wrap pl-tips-${tipSide}`}
      style={style}
      ref={innerRef}
      role="toolbar"
      aria-label="Promptly"
    >
      <button
        className="pl-tool pl-badge"
        data-tip="Prompt breakdown"
        data-tip-align="start"
        aria-label="Promptly: open prompt breakdown"
        aria-pressed={showing('breakdown')}
        onClick={() => toggle('breakdown')}
      >
        <PMark size={14} />
      </button>
      <button className="pl-improve-btn" data-tip="Rewrite this prompt" onClick={improveNow}>
        <SparklesIcon size={14} />
        Improve
      </button>
      <button
        className="pl-tool pl-library-btn"
        data-tip="Prompt library"
        aria-label="Open the prompt library"
        aria-pressed={showing('library')}
        onClick={() => toggle('library')}
      >
        <BookOpenIcon size={15} />
      </button>
      <span className="pl-tool-sep" aria-hidden="true" />
      {score !== null && band && (
        <button
          className={`pl-score pl-${band.band}`}
          data-tip={`${band.label} prompt · see why`}
          aria-label={`Prompt score ${score}, ${band.label}. Open the breakdown`}
          onClick={() => toggle('breakdown')}
        >
          <span className="pl-score-dot" aria-hidden="true" />
          <span className="pl-score-num">{score}</span>
        </button>
      )}
      <button
        className="pl-tool pl-menu"
        data-tip="Settings"
        data-tip-align="end"
        aria-label="Promptly settings"
        onClick={openSettings}
      >
        <EllipsisIcon />
      </button>
    </div>
  );
}
