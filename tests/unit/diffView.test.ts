import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiffView } from '../../src/overlay/DiffView';

const render = (original: string, improved: string) =>
  renderToStaticMarkup(createElement(DiffView, { original, improved }));

describe('DiffView', () => {
  it('highlights inserted words', () => {
    expect(render('make website', 'Act as an engineer.\n\nmake website')).toContain(
      '<ins>Act as an engineer.',
    );
  });

  it('does not highlight insertions that are only line breaks or spaces', () => {
    const html = render('a\nb', 'a\n\nb');
    expect(html).not.toContain('<ins');
  });

  it('keeps line breaks around inserted text out of the highlight', () => {
    const html = render('keep', 'keep\n\nAdded line.\n\nMore.');
    expect(html).toContain('<ins>Added line.</ins>');
    expect(html).toContain('<ins>More.</ins>');
    expect(html).not.toMatch(/<ins>[^<]*\n[^<]*<\/ins>/);
  });
});
