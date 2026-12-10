import { Fragment } from 'react';
import { diffParts } from './diff';

/**
 * Inserted text, highlighted line by line. Line breaks and bare spaces stay
 * outside the highlight: a tinted box around a line break draws a stray sliver.
 */
function Insertion({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\s*\n\s*)/)
        .filter(Boolean)
        .map((seg, i) =>
          seg.trim() ? <ins key={i}>{seg}</ins> : <Fragment key={i}>{seg}</Fragment>,
        )}
    </>
  );
}

export function DiffView({ original, improved }: { original: string; improved: string }) {
  const parts = diffParts(original, improved);
  return (
    <div className="pl-diff">
      {parts.map((p, i) =>
        p.op === 1 ? (
          <Insertion key={i} text={p.text} />
        ) : p.op === -1 ? (
          <del key={i}>{p.text}</del>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </div>
  );
}
