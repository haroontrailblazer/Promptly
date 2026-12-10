import type { CSSProperties, Ref } from 'react';
import { useOverlayStore } from './store';
import { bandOf } from './insights';
import { BookOpenIcon, EllipsisIcon, PMark, SparklesIcon } from '../ui/icons';

export { PMark };

/** Glass pill that floats next to the prompt box. */
export function Toolbar({
  style,
  innerRef,
}: {
  style: CSSProperties;
  innerRef?: Ref<HTMLDivElement>;
}) {
  const { analysis, openPanel, startImprove } = useOverlayStore();
  const score = analysis?.score.overall ?? null;
  const band = score === null ? null : bandOf(score);

  const improveNow = () => {
    openPanel('improve');
    void startImprove();
  };
  const openSettings = () =>
    void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }).catch(() => {});

  return (
    <div
      className="pl-badge-wrap"
      style={style}
      ref={innerRef}
      role="toolbar"
      aria-label="Promptly"
    >
      <button
        className="pl-tool pl-badge"
        title="Promptly: prompt breakdown"
        aria-label="Promptly: open prompt breakdown"
        onClick={() => openPanel('breakdown')}
      >
        <PMark size={14} />
      </button>
      <button className="pl-improve-btn" title="Improve prompt" onClick={improveNow}>
        <SparklesIcon size={14} />
        Improve
      </button>
      <button
        className="pl-tool pl-library-btn"
        title="Prompt library"
        aria-label="Open the prompt library"
        onClick={() => openPanel('library')}
      >
        <BookOpenIcon size={15} />
      </button>
      <span className="pl-tool-sep" aria-hidden="true" />
      {score !== null && band && (
        <button
          className={`pl-score pl-${band.band}`}
          title={`Prompt score ${score} (${band.label}). Open the breakdown`}
          aria-label={`Prompt score ${score}, ${band.label}. Open the breakdown`}
          onClick={() => openPanel('breakdown')}
        >
          <span className="pl-score-dot" aria-hidden="true" />
          <span className="pl-score-num">{score}</span>
        </button>
      )}
      <button
        className="pl-tool pl-menu"
        title="Promptly settings"
        aria-label="Promptly settings"
        onClick={openSettings}
      >
        <EllipsisIcon />
      </button>
    </div>
  );
}
