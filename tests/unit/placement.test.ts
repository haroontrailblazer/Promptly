import { describe, it, expect } from 'vitest';
import {
  placeToolbar,
  placePanel,
  placeDraggedPanel,
  EDGE,
  GAP,
  type Box,
} from '../../src/overlay/placement';

const vp = { width: 1280, height: 800 };
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
const TOOLBAR = { width: 220, height: 36 };
const PANEL = { width: 372, height: 420 };

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const insideViewport = (r: Box, v = vp) =>
  r.left >= EDGE && r.top >= EDGE && r.right <= v.width - EDGE && r.bottom <= v.height - EDGE;

function toolbarBox(anchor: Box, v = vp): Box | null {
  const pos = placeToolbar(anchor, TOOLBAR, v);
  return pos
    ? {
        left: pos.left,
        top: pos.top,
        right: pos.left + TOOLBAR.width,
        bottom: pos.top + TOOLBAR.height,
      }
    : null;
}

function panelBox(anchor: Box, panel = PANEL, v = vp): Box {
  const p = placePanel(anchor, toolbarBox(anchor, v), panel, v);
  const height = Math.min(panel.height, p.maxHeight);
  return { left: p.left, top: p.top, right: p.left + p.width, bottom: p.top + height };
}

describe('placeToolbar', () => {
  it('sits just above the prompt box, right-aligned with it', () => {
    const anchor = box(300, 600, 700, 120);
    expect(placeToolbar(anchor, TOOLBAR, vp)).toEqual({
      left: 1000 - TOOLBAR.width,
      top: 600 - GAP - TOOLBAR.height,
    });
  });

  it('moves below the prompt box when there is no room above it', () => {
    const anchor = box(300, 20, 700, 120);
    const tb = toolbarBox(anchor)!;
    expect(tb.top).toBe(anchor.bottom + GAP);
    expect(overlaps(tb, anchor)).toBe(false);
  });

  it('tucks into the prompt box corner when the box fills the window height', () => {
    const anchor = box(300, 4, 700, 792);
    const tb = toolbarBox(anchor)!;
    expect(insideViewport(tb)).toBe(true);
    expect(tb.right).toBeLessThanOrEqual(anchor.right);
    expect(tb.top).toBeGreaterThanOrEqual(anchor.top);
  });

  it('stays inside the window when the prompt box runs past the right edge', () => {
    const tb = toolbarBox(box(900, 600, 600, 100))!;
    expect(tb.right).toBe(vp.width - EDGE);
  });

  it('stays inside the window for a narrow prompt box at the left edge', () => {
    const tb = toolbarBox(box(0, 600, 120, 60))!;
    expect(tb.left).toBe(EDGE);
  });

  it('hides when the prompt box is scrolled out of view', () => {
    expect(placeToolbar(box(300, -300, 700, 120), TOOLBAR, vp)).toBeNull();
    expect(placeToolbar(box(300, 900, 700, 120), TOOLBAR, vp)).toBeNull();
  });

  it('hides when the prompt box has no size', () => {
    expect(placeToolbar(box(0, 0, 0, 0), TOOLBAR, vp)).toBeNull();
  });

  it('skips a spot that would cover page controls', () => {
    const anchor = box(300, 300, 700, 120);
    const busyAbove = (b: Box) => b.bottom > anchor.top - 50 && b.bottom <= anchor.top;
    const tb = placeToolbar(anchor, TOOLBAR, vp, (b) => !busyAbove(b))!;
    expect(tb.top).toBe(anchor.bottom + GAP);
  });

  it('tries the left end of the prompt box before giving up on a free spot', () => {
    const anchor = box(300, 600, 700, 120); // no room below
    const busyRight = (b: Box) => b.right > 800;
    const tb = placeToolbar(anchor, TOOLBAR, vp, (b) => !busyRight(b))!;
    expect(tb).toEqual({ left: anchor.left, top: anchor.top - GAP - TOOLBAR.height });
  });

  it('keeps the usual spot when every spot covers page controls', () => {
    const anchor = box(300, 300, 700, 120);
    expect(placeToolbar(anchor, TOOLBAR, vp, () => false)).toEqual(
      placeToolbar(anchor, TOOLBAR, vp),
    );
  });
});

describe('placePanel', () => {
  it('opens above the toolbar without touching it', () => {
    const anchor = box(300, 600, 700, 120);
    const tb = toolbarBox(anchor)!;
    const p = panelBox(anchor);
    expect(p.bottom).toBeLessThanOrEqual(tb.top - GAP);
    expect(p.right).toBe(anchor.right);
  });

  it('lines up with the toolbar when it sits at the left end of the prompt box', () => {
    const anchor = box(300, 600, 700, 120);
    const toolbar = box(300, 556, TOOLBAR.width, TOOLBAR.height);
    expect(placePanel(anchor, toolbar, PANEL, vp).left).toBe(300);
  });

  it('opens below the prompt box when the box is near the top', () => {
    const anchor = box(300, 40, 700, 100);
    const tb = toolbarBox(anchor)!;
    const p = panelBox(anchor);
    expect(p.top).toBeGreaterThanOrEqual(Math.max(anchor.bottom, tb.bottom) + GAP);
    expect(insideViewport(p)).toBe(true);
  });

  it('shrinks into the larger free side instead of covering the prompt box', () => {
    const anchor = box(300, 300, 700, 150);
    const p = panelBox(anchor, { width: 372, height: 700 });
    expect(overlaps(p, anchor)).toBe(false);
    expect(overlaps(p, toolbarBox(anchor)!)).toBe(false);
    expect(insideViewport(p)).toBe(true);
  });

  it('stays inside the window when the prompt box fills the screen', () => {
    const p = panelBox(box(0, 0, 1280, 800));
    expect(insideViewport(p)).toBe(true);
  });

  it('stays in the window after the prompt box scrolls out of view', () => {
    const scrolledUp = placePanel(box(300, -400, 700, 120), null, PANEL, vp);
    expect(scrolledUp.top).toBeGreaterThanOrEqual(EDGE);
    const scrolledDown = placePanel(box(300, 1200, 700, 120), null, PANEL, vp);
    expect(scrolledDown.top + Math.min(PANEL.height, scrolledDown.maxHeight)).toBeLessThanOrEqual(
      vp.height - EDGE,
    );
  });

  it('narrows to fit a small window', () => {
    const small = { width: 320, height: 600 };
    const p = placePanel(box(10, 400, 300, 80), null, PANEL, small);
    expect(p.width).toBe(small.width - 2 * EDGE);
    expect(p.left).toBe(EDGE);
  });

  it('never leaves the window, wherever the prompt box is', () => {
    for (let top = -100; top <= 900; top += 50) {
      for (let left = -200; left <= 1200; left += 150) {
        const anchor = box(left, top, 640, 110);
        if (!toolbarBox(anchor)) continue;
        expect(insideViewport(panelBox(anchor)), `anchor at ${left},${top}`).toBe(true);
      }
    }
  });
});

describe('placeDraggedPanel', () => {
  it('keeps a dragged panel fully on screen', () => {
    const p = placeDraggedPanel({ x: 1200, y: 760 }, PANEL, vp);
    expect(p.left).toBe(vp.width - EDGE - PANEL.width);
    expect(p.top).toBe(vp.height - EDGE - PANEL.height);
  });

  it('caps the height of a panel taller than the window', () => {
    const p = placeDraggedPanel({ x: 100, y: 300 }, { width: 372, height: 2000 }, vp);
    expect(p.top).toBe(EDGE);
    expect(p.maxHeight).toBe(vp.height - 2 * EDGE);
  });
});
