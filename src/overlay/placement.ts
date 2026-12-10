/**
 * Where the toolbar and panel go on the host page. Pure geometry, so the rules
 * are testable: stay inside the window, never cover the prompt box while
 * there is room elsewhere, and hide when the prompt box is off screen.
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
export interface PanelPlacement {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

/** Minimum distance from the window edges. */
export const EDGE = 8;
/** Space between the prompt box, the toolbar and the panel. */
export const GAP = 8;
/** Below this height a panel squeezed beside the prompt box is unusable. */
export const MIN_PANEL_H = 200;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Spots, best first: above the prompt box at its right end, below it, then
 * the same two at its left end. `isFree` reports whether a spot would cover
 * the page's own controls; the first free spot wins, else the best spot.
 */
export function placeToolbar(
  anchor: Box,
  size: Size,
  vp: Viewport,
  isFree: (spot: Box) => boolean = () => true,
): { left: number; top: number } | null {
  const empty = anchor.right - anchor.left <= 0 || anchor.bottom - anchor.top <= 0;
  const offScreen =
    anchor.bottom <= 0 || anchor.top >= vp.height || anchor.right <= 0 || anchor.left >= vp.width;
  if (empty || offScreen) return null;

  const maxLeft = vp.width - size.width - EDGE;
  const rightEnd = clamp(anchor.right - size.width, EDGE, maxLeft);
  const leftEnd = clamp(anchor.left, EDGE, maxLeft);
  const above = anchor.top - GAP - size.height;
  const below = anchor.bottom + GAP;
  const rows = [above >= EDGE && above, below + size.height <= vp.height - EDGE && below].filter(
    (top): top is number => top !== false,
  );
  const spots = [rightEnd, leftEnd].flatMap((left) => rows.map((top) => ({ left, top })));
  if (spots.length > 0) {
    const free = spots.find((s) =>
      isFree({ left: s.left, top: s.top, right: s.left + size.width, bottom: s.top + size.height }),
    );
    return free ?? spots[0];
  }

  // The prompt box fills the window: tuck into its top-right corner.
  return {
    left: clamp(anchor.right - size.width - GAP, EDGE, vp.width - size.width - EDGE),
    top: clamp(anchor.top + GAP, EDGE, vp.height - size.height - EDGE),
  };
}

export function placePanel(
  anchor: Box,
  toolbar: Box | null,
  panel: Size,
  vp: Viewport,
): PanelPlacement {
  const width = Math.min(panel.width, vp.width - 2 * EDGE);
  // Line up with whichever end of the prompt box the toolbar went to.
  const toolbarAtLeft = toolbar && toolbar.left - anchor.left < anchor.right - toolbar.right;
  const left = clamp(
    toolbarAtLeft ? toolbar.left : anchor.right - width,
    EDGE,
    vp.width - width - EDGE,
  );
  const fullHeight = vp.height - 2 * EDGE;
  const height = Math.min(panel.height, fullHeight);

  // Treat the prompt box and the toolbar as one block to keep clear of.
  const blockTop = Math.min(anchor.top, toolbar?.top ?? anchor.top);
  const blockBottom = Math.max(anchor.bottom, toolbar?.bottom ?? anchor.bottom);
  // Kept inside the window, so a prompt box scrolled out of view frees it all.
  const ceiling = Math.min(blockTop - GAP, vp.height - EDGE);
  const floor = Math.max(blockBottom + GAP, EDGE);
  const spaceAbove = ceiling - EDGE;
  const spaceBelow = vp.height - EDGE - floor;

  if (height <= spaceAbove) return { left, width, top: ceiling - height, maxHeight: spaceAbove };
  if (height <= spaceBelow) return { left, width, top: floor, maxHeight: spaceBelow };

  const aboveIsBigger = spaceAbove >= spaceBelow;
  const space = aboveIsBigger ? spaceAbove : spaceBelow;
  if (space >= MIN_PANEL_H) {
    return { left, width, top: aboveIsBigger ? EDGE : floor, maxHeight: space };
  }
  // No usable room beside the prompt box: cover it, but stay in the window.
  return { left, width, top: EDGE, maxHeight: fullHeight };
}

/** The visible window, minus any page scrollbars. */
export function viewportSize(): Viewport {
  const doc = document.documentElement;
  return {
    width: Math.min(window.innerWidth, doc.clientWidth || window.innerWidth),
    height: Math.min(window.innerHeight, doc.clientHeight || window.innerHeight),
  };
}

export function placeDraggedPanel(
  pos: { x: number; y: number },
  panel: Size,
  vp: Viewport,
): PanelPlacement {
  const width = Math.min(panel.width, vp.width - 2 * EDGE);
  const height = Math.min(panel.height, vp.height - 2 * EDGE);
  const left = clamp(pos.x, EDGE, vp.width - width - EDGE);
  const top = clamp(pos.y, EDGE, vp.height - height - EDGE);
  return { left, top, width, maxHeight: vp.height - top - EDGE };
}
