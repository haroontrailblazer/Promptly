import { describe, it, expect } from 'vitest';
import {
  placeToolbar,
  placePanel,
  placeDraggedPanel,
  pickComposerBox,
  colorAlpha,
  EDGE,
  GAP,
  MIN_PANEL_H,
  type Box,
  type ToolbarPlacement,
  type PanelPlacement,
} from '../../src/overlay/placement';

const vp = { width: 1280, height: 800 };
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
const TOOLBAR = { width: 220, height: 36 };
const PANEL_W = 372;

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const insideViewport = (r: Box, v = vp) =>
  r.left >= EDGE && r.top >= EDGE && r.right <= v.width - EDGE && r.bottom <= v.height - EDGE;
const toolbarBox = (t: ToolbarPlacement): Box => box(t.left, t.top, TOOLBAR.width, TOOLBAR.height);
/** The panel's box at its tallest: content can only make it shorter. */
function panelBox(p: PanelPlacement, v = vp): Box {
  const top = p.top ?? v.height - p.bottom! - p.maxHeight;
  return { left: p.left, top, right: p.left + p.width, bottom: top + p.maxHeight };
}

describe('placeToolbar', () => {
  it('sits above the composer at its right end when there is room above', () => {
    const anchor = box(300, 600, 700, 120);
    expect(placeToolbar(anchor, TOOLBAR, vp)).toEqual({
      left: 1000 - TOOLBAR.width,
      top: 600 - GAP - TOOLBAR.height,
      side: 'above',
      align: 'end',
    });
  });

  it('sits below the composer when the composer is near the top of the window', () => {
    const anchor = box(300, 150, 700, 52);
    const t = placeToolbar(anchor, TOOLBAR, vp)!;
    expect(t.side).toBe('below');
    expect(t.top).toBe(anchor.bottom + GAP);
  });

  it('picks the side with more room when neither side has plenty', () => {
    const tall = { width: 1000, height: 660 };
    expect(placeToolbar(box(30, 380, 760, 52), TOOLBAR, tall)!.side).toBe('above');
    expect(placeToolbar(box(30, 180, 760, 52), TOOLBAR, tall)!.side).toBe('below');
  });

  it('keeps its side while the composer shifts a little', () => {
    const tall = { width: 1000, height: 660 };
    // 322 px above, 270 px below: close enough that it stays where it was.
    const anchor = box(30, 330, 760, 52);
    expect(placeToolbar(anchor, TOOLBAR, tall, undefined, 'below')!.side).toBe('below');
    expect(placeToolbar(anchor, TOOLBAR, tall, undefined, 'above')!.side).toBe('above');
  });

  it('moves to the left end when the right end would cover page controls', () => {
    const anchor = box(300, 600, 700, 120);
    const t = placeToolbar(anchor, TOOLBAR, vp, (b) => (b.right <= 800 ? 0 : 1))!;
    expect(t).toMatchObject({ left: 300, side: 'above', align: 'start' });
  });

  it('switches sides when both ends of its side would cover page controls', () => {
    const tall = { width: 1280, height: 1000 };
    const anchor = box(300, 440, 700, 120);
    expect(placeToolbar(anchor, TOOLBAR, tall)!.side).toBe('above');
    const t = placeToolbar(anchor, TOOLBAR, tall, (b) => (b.top > anchor.bottom ? 0 : 1))!;
    expect(t).toMatchObject({ side: 'below', top: anchor.bottom + GAP });
  });

  it('keeps the usual spot when every spot covers page controls', () => {
    const anchor = box(300, 300, 700, 120);
    expect(placeToolbar(anchor, TOOLBAR, vp, () => 3)).toEqual(placeToolbar(anchor, TOOLBAR, vp));
  });

  it('takes the spot that covers the least when none is clear', () => {
    const anchor = box(300, 600, 700, 120); // only the row above fits
    // A heading ends just inside the right-end spot; the left-end spot is clear of it.
    const covered = (b: Box) => (b.right > 900 ? 4 : b.left < 320 ? 1 : 2);
    expect(placeToolbar(anchor, TOOLBAR, vp, covered)).toMatchObject({ align: 'start' });
  });

  it('tucks into the composer corner when the composer fills the window', () => {
    const anchor = box(300, 4, 700, 792);
    const t = placeToolbar(anchor, TOOLBAR, vp)!;
    expect(insideViewport(toolbarBox(t))).toBe(true);
    expect(t.left + TOOLBAR.width).toBeLessThanOrEqual(anchor.right);
    expect(t.top).toBeGreaterThanOrEqual(anchor.top);
  });

  it('stays inside the window at either edge', () => {
    expect(placeToolbar(box(900, 600, 600, 100), TOOLBAR, vp)!.left).toBe(
      vp.width - EDGE - TOOLBAR.width,
    );
    expect(placeToolbar(box(0, 600, 120, 60), TOOLBAR, vp)!.left).toBe(EDGE);
  });

  it('hides when the composer is off screen or has no size', () => {
    expect(placeToolbar(box(300, -300, 700, 120), TOOLBAR, vp)).toBeNull();
    expect(placeToolbar(box(300, 900, 700, 120), TOOLBAR, vp)).toBeNull();
    expect(placeToolbar(box(0, 0, 0, 0), TOOLBAR, vp)).toBeNull();
  });
});

describe('placePanel', () => {
  it('pins its bottom edge just above a toolbar that sits above the composer', () => {
    const t = placeToolbar(box(300, 600, 700, 120), TOOLBAR, vp)!;
    const p = placePanel(t, TOOLBAR, PANEL_W, vp);
    expect(p.top).toBeUndefined();
    expect(p.bottom).toBe(vp.height - (t.top - GAP));
    expect(p.maxHeight).toBe(t.top - GAP - EDGE);
    expect(p.left + p.width).toBe(t.left + TOOLBAR.width);
  });

  it('pins its top edge just below a toolbar that sits below the composer', () => {
    const t = placeToolbar(box(300, 150, 700, 52), TOOLBAR, vp)!;
    const p = placePanel(t, TOOLBAR, PANEL_W, vp);
    expect(p.bottom).toBeUndefined();
    expect(p.top).toBe(t.top + TOOLBAR.height + GAP);
    expect(p.maxHeight).toBe(vp.height - EDGE - p.top!);
  });

  it('lines up with a toolbar at the left end of the composer', () => {
    const t: ToolbarPlacement = { left: 300, top: 556, side: 'above', align: 'start' };
    expect(placePanel(t, TOOLBAR, PANEL_W, vp).left).toBe(300);
  });

  it('never covers the composer or toolbar and never leaves the window', () => {
    for (let top = 0; top <= 740; top += 20) {
      for (let left = -200; left <= 1200; left += 140) {
        const anchor = box(left, top, 640, 52);
        const t = placeToolbar(anchor, TOOLBAR, vp);
        if (!t) continue;
        const p = panelBox(placePanel(t, TOOLBAR, PANEL_W, vp));
        const where = `composer at ${left},${top}`;
        expect(insideViewport(p), where).toBe(true);
        if (p.bottom - p.top >= MIN_PANEL_H) {
          expect(overlaps(p, anchor), where).toBe(false);
          expect(overlaps(p, toolbarBox(t)), where).toBe(false);
        }
      }
    }
  });

  it('narrows to fit a small window', () => {
    const small = { width: 320, height: 600 };
    const t = placeToolbar(box(10, 400, 300, 80), TOOLBAR, small)!;
    const p = placePanel(t, TOOLBAR, PANEL_W, small);
    expect(p.width).toBe(small.width - 2 * EDGE);
    expect(p.left).toBe(EDGE);
  });

  it('docks to the bottom-right corner when the toolbar is hidden', () => {
    expect(placePanel(null, TOOLBAR, PANEL_W, vp)).toEqual({
      left: vp.width - EDGE - PANEL_W,
      width: PANEL_W,
      bottom: EDGE,
      maxHeight: vp.height - 2 * EDGE,
    });
  });
});

describe('placeDraggedPanel', () => {
  it('keeps a dragged panel on screen', () => {
    const p = placeDraggedPanel({ x: 1200, y: 760 }, PANEL_W, vp);
    expect(p.left).toBe(vp.width - EDGE - PANEL_W);
    expect(p.top).toBe(vp.height - EDGE - MIN_PANEL_H);
    expect(p.maxHeight).toBe(MIN_PANEL_H);
  });

  it('lets the panel grow down to the window edge from where it was dropped', () => {
    const p = placeDraggedPanel({ x: 100, y: 300 }, PANEL_W, vp);
    expect(p).toEqual({ left: 100, top: 300, width: PANEL_W, maxHeight: vp.height - EDGE - 300 });
  });
});

describe('colorAlpha', () => {
  it('reads the alpha of computed colours in any format', () => {
    expect(colorAlpha('transparent')).toBe(0);
    expect(colorAlpha('rgba(0, 0, 0, 0)')).toBe(0);
    expect(colorAlpha('rgba(48, 48, 48, 0.5)')).toBe(0.5);
    expect(colorAlpha('rgb(48, 48, 48)')).toBe(1);
    expect(colorAlpha('oklch(0.27 0 0 / 0.4)')).toBe(0.4);
    expect(colorAlpha('color(srgb 1 1 1 / 50%)')).toBe(0.5);
    expect(colorAlpha('oklch(0.27 0 0)')).toBe(1);
  });
});

describe('pickComposerBox', () => {
  const editor = box(320, 520, 560, 24);

  it('picks the nearest framed ancestor: the box the user sees', () => {
    const chain = [
      { rect: editor, framed: false },
      { rect: box(320, 510, 560, 44), framed: false },
      { rect: box(300, 500, 700, 104), framed: true },
      { rect: box(0, 0, 1280, 800), framed: true },
    ];
    expect(pickComposerBox(chain, vp)).toBe(2);
  });

  it('keeps the editor when the editor itself is framed', () => {
    const chain = [
      { rect: editor, framed: true },
      { rect: box(300, 500, 700, 104), framed: true },
    ];
    expect(pickComposerBox(chain, vp)).toBe(0);
  });

  it('ignores page-sized containers', () => {
    const chain = [
      { rect: editor, framed: false },
      { rect: box(0, 300, 1280, 500), framed: true },
    ];
    expect(pickComposerBox(chain, vp)).toBe(0);
  });

  it('ignores containers much taller than the editor', () => {
    const chain = [
      { rect: editor, framed: false },
      { rect: box(300, 200, 700, 420), framed: true },
    ];
    expect(pickComposerBox(chain, vp)).toBe(0);
  });
});
