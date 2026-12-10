/**
 * Where the toolbar and panel go on the host page. Pure geometry, so the rules
 * are testable:
 * - Everything anchors to the composer box the user sees, not the inner editor.
 * - The toolbar picks a side of the composer from where the composer sits, and
 *   keeps it while the composer only shifts a little. Opening the panel never
 *   moves it.
 * - The panel attaches to the toolbar's side with that edge pinned, so its
 *   content height can only make it shorter, never move it.
 * - Nothing leaves the window or covers the composer while there is room.
 */
export interface Box {
  top: number;
  left: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Viewport {
  width: number;
  height: number;
}
export type Side = 'above' | 'below' | 'inside';
export interface ToolbarPlacement {
  left: number;
  top: number;
  side: Side;
  /** Which end of the composer the toolbar lines up with. */
  align: 'start' | 'end';
}
/** Pinned by `top` (grows down) or `bottom` (grows up), never both. */
export interface PanelPlacement {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Minimum distance from the window edges. */
export const EDGE = 8;
/** Space between the composer, the toolbar and the panel. */
export const GAP = 8;
/** Below this height a panel is too cramped to use. */
export const MIN_PANEL_H = 200;
/** Room above the composer that fits a full panel: above wins outright. */
export const COMFORT_H = 420;
/** Extra room the other side needs before the toolbar switches to it. */
const STICKY = 80;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

function chooseSide(anchor: Box, vp: Viewport, prev?: Side): 'above' | 'below' {
  const room = { above: anchor.top - EDGE, below: vp.height - EDGE - anchor.bottom };
  if (prev === 'above' || prev === 'below') {
    const other = prev === 'above' ? 'below' : 'above';
    if (room[prev] >= COMFORT_H || room[other] - room[prev] < STICKY) return prev;
  }
  if (room.above >= COMFORT_H) return 'above';
  return room.above >= room.below ? 'above' : 'below';
}

/**
 * `coverage` scores how much of the page a spot would cover (its controls and
 * text; 0 = clear). Spots, best first: the chosen side at the composer's right
 * end, then its left end, then the same on the other side if a panel still
 * fits there. The first clear spot wins, else the one that covers the least.
 */
export function placeToolbar(
  anchor: Box,
  size: Size,
  vp: Viewport,
  coverage: (spot: Box) => number = () => 0,
  prevSide?: Side,
): ToolbarPlacement | null {
  const empty = anchor.right - anchor.left <= 0 || anchor.bottom - anchor.top <= 0;
  const offScreen =
    anchor.bottom <= 0 || anchor.top >= vp.height || anchor.right <= 0 || anchor.left >= vp.width;
  if (empty || offScreen) return null;

  const maxLeft = vp.width - size.width - EDGE;
  const ends = [
    { align: 'end' as const, left: clamp(anchor.right - size.width, EDGE, maxLeft) },
    { align: 'start' as const, left: clamp(anchor.left, EDGE, maxLeft) },
  ];
  const rowTop = {
    above: anchor.top - GAP - size.height,
    below: anchor.bottom + GAP,
  };
  const fits = {
    above: rowTop.above >= EDGE,
    below: rowTop.below + size.height <= vp.height - EDGE,
  };
  const panelRoom = {
    above: rowTop.above - GAP - EDGE,
    below: vp.height - EDGE - (rowTop.below + size.height + GAP),
  };

  const first = chooseSide(anchor, vp, prevSide);
  const second: 'above' | 'below' = first === 'above' ? 'below' : 'above';
  const spots: ToolbarPlacement[] = [];
  for (const side of [first, second]) {
    if (!fits[side]) continue;
    if (side === second && panelRoom[side] < MIN_PANEL_H) continue;
    for (const end of ends) {
      spots.push({ left: end.left, top: rowTop[side], side, align: end.align });
    }
  }

  if (spots.length > 0) {
    let best = spots[0];
    let bestCover = Infinity;
    for (const s of spots) {
      const cover = coverage({
        left: s.left,
        top: s.top,
        right: s.left + size.width,
        bottom: s.top + size.height,
      });
      if (cover === 0) return s;
      if (cover < bestCover) [best, bestCover] = [s, cover];
    }
    return best;
  }

  // The composer fills the window: tuck into its top-right corner.
  return {
    left: clamp(anchor.right - size.width - GAP, EDGE, maxLeft),
    top: clamp(anchor.top + GAP, EDGE, vp.height - size.height - EDGE),
    side: 'inside',
    align: 'end',
  };
}

export function placePanel(
  toolbar: ToolbarPlacement | null,
  toolbarSize: Size,
  panelWidth: number,
  vp: Viewport,
): PanelPlacement {
  const width = Math.min(panelWidth, vp.width - 2 * EDGE);
  if (!toolbar) {
    // Composer scrolled away: dock in the bottom-right corner.
    return {
      left: vp.width - EDGE - width,
      width,
      bottom: EDGE,
      maxHeight: vp.height - 2 * EDGE,
    };
  }

  const left = clamp(
    toolbar.align === 'start' ? toolbar.left : toolbar.left + toolbarSize.width - width,
    EDGE,
    vp.width - width - EDGE,
  );
  if (toolbar.side === 'above') {
    const edge = toolbar.top - GAP;
    const maxHeight = edge - EDGE;
    if (maxHeight >= MIN_PANEL_H) return { left, width, bottom: vp.height - edge, maxHeight };
  } else {
    const top = toolbar.top + toolbarSize.height + GAP;
    const maxHeight = vp.height - EDGE - top;
    if (maxHeight >= MIN_PANEL_H) return { left, width, top, maxHeight };
  }
  // Too little room beside the toolbar: use the full window height.
  return { left, width, top: EDGE, maxHeight: vp.height - 2 * EDGE };
}

export function placeDraggedPanel(
  pos: { x: number; y: number },
  panelWidth: number,
  vp: Viewport,
): PanelPlacement & { top: number } {
  const width = Math.min(panelWidth, vp.width - 2 * EDGE);
  const left = clamp(pos.x, EDGE, vp.width - width - EDGE);
  const top = clamp(pos.y, EDGE, vp.height - EDGE - MIN_PANEL_H);
  return { left, top, width, maxHeight: vp.height - EDGE - top };
}

/** Alpha of a computed CSS colour: rgb(), rgba(), or any `… / a)` form. */
export function colorAlpha(color: string): number {
  if (!color || color === 'transparent') return 0;
  const slash = /\/\s*([\d.]+)(%?)\s*\)\s*$/.exec(color);
  if (slash) return slash[2] ? parseFloat(slash[1]) / 100 : parseFloat(slash[1]);
  const rgba = /^rgba\(([^)]+)\)$/.exec(color);
  if (rgba) {
    const parts = rgba[1].split(',');
    if (parts.length === 4) return parseFloat(parts[3]);
  }
  return 1;
}

/**
 * The composer box the user sees around the editor: the nearest framed
 * (filled, bordered or shadowed) element, starting with the editor itself.
 * `chain[0]` is the editor, then its ancestors. Returns an index into it.
 */
export function pickComposerBox(chain: { rect: Box; framed: boolean }[], vp: Viewport): number {
  const editor = chain[0]?.rect;
  if (!editor) return 0;
  const editorH = editor.bottom - editor.top;
  for (let i = 0; i < Math.min(chain.length, 8); i++) {
    const r = chain[i].rect;
    const tooBig =
      r.right - r.left > vp.width * 0.9 || r.bottom - r.top > Math.max(editorH + 200, editorH * 2);
    if (i > 0 && tooBig) break;
    const contains =
      r.left <= editor.left + 1 &&
      r.top <= editor.top + 1 &&
      r.right >= editor.right - 1 &&
      r.bottom >= editor.bottom - 1;
    if (chain[i].framed && contains) return i;
  }
  return 0;
}

function isFramed(cs: CSSStyleDeclaration): boolean {
  const border =
    parseFloat(cs.borderTopWidth) > 0 &&
    cs.borderTopStyle !== 'none' &&
    colorAlpha(cs.borderTopColor) > 0.02;
  return (
    colorAlpha(cs.backgroundColor) > 0.02 ||
    cs.backgroundImage !== 'none' ||
    border ||
    (cs.boxShadow !== '' && cs.boxShadow !== 'none')
  );
}

/** DOM side of `pickComposerBox`. */
export function findComposerBox(editor: HTMLElement): HTMLElement {
  const chain: HTMLElement[] = [];
  for (
    let el: HTMLElement | null = editor;
    el && el !== document.body && el !== document.documentElement && chain.length < 8;
    el = el.parentElement
  ) {
    chain.push(el);
  }
  const data = chain.map((el) => ({
    rect: el.getBoundingClientRect(),
    framed: isFramed(getComputedStyle(el)),
  }));
  return chain[pickComposerBox(data, viewportSize())] ?? editor;
}

/** The visible window, minus any page scrollbars. */
export function viewportSize(): Viewport {
  const doc = document.documentElement;
  return {
    width: Math.min(window.innerWidth, doc.clientWidth || window.innerWidth),
    height: Math.min(window.innerHeight, doc.clientHeight || window.innerHeight),
  };
}
