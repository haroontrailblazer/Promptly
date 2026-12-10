import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useOverlayStore } from './store';
import { Toolbar } from './Toolbar';
import { Card } from './Card';
import {
  placeDraggedPanel,
  placePanel,
  placeToolbar,
  viewportSize,
  type Box,
  type Side,
  type Size,
} from './placement';

const PANEL_W = 372;

/** Host-page elements the toolbar should not sit on top of. */
const PAGE_CONTROL = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'label',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[contenteditable]:not([contenteditable="false"])',
].join(',');

/** True when (x, y) lands on one of `el`'s own lines of text. */
function hitsText(el: Element, x: number, y: number): boolean {
  for (const node of el.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    }
  }
  return false;
}

const coverageCache = new Map<string, { at: number; value: number }>();

/**
 * How much of the page a toolbar at `spot` would hide: the number of sample
 * points that land on the page's controls or text. 0 means the spot is clear.
 */
function pageCoverage(spot: Box, host: Element | null): number {
  const key = `${spot.left},${spot.top},${spot.right},${spot.bottom}`;
  const now = performance.now();
  const cached = coverageCache.get(key);
  if (cached && now - cached.at < 500) return cached.value;
  if (coverageCache.size > 64) coverageCache.clear();

  const xs: number[] = [];
  for (let x = spot.left + 4; x < spot.right - 4; x += 20) xs.push(x);
  xs.push(spot.right - 4);
  const ys = [spot.top + 9, spot.bottom - 9];
  let value = 0;
  for (const y of ys) {
    for (const x of xs) {
      const hit = document.elementsFromPoint(x, y).find((el) => el !== host);
      if (hit && (hit.closest(PAGE_CONTROL) || hitsText(hit, x, y))) value++;
    }
  }
  coverageCache.set(key, { at: now, value });
  return value;
}

function useSize(ref: React.RefObject<HTMLElement | null>, fallback: Size, active = true) {
  const [size, setSize] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const update = () =>
      setSize((s) =>
        s.width === el.offsetWidth && s.height === el.offsetHeight
          ? s
          : { width: el.offsetWidth, height: el.offsetHeight },
      );
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, active]);
  return size;
}

export function App() {
  const { anchor, cardOpen, settings, panelPos } = useOverlayStore();
  const toolEl = useRef<HTMLDivElement | null>(null);
  const toolSize = useSize(toolEl, { width: 236, height: 38 }, anchor !== null);
  const [vp, setVp] = useState(viewportSize);
  // The toolbar's last side, so it does not flip while the composer only
  // shifts a little (e.g. grows by a line).
  const lastSide = useRef<Side | undefined>(undefined);

  // Follow the browser theme live, not just at mount.
  const [sysDark, setSysDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', onChange);
    const onResize = () => setVp(viewportSize());
    window.addEventListener('resize', onResize);
    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const host = document.querySelector('promptly-root');
  const coverage = (spot: Box) => {
    try {
      return pageCoverage(spot, host);
    } catch {
      return 0;
    }
  };
  const tool = anchor ? placeToolbar(anchor, toolSize, vp, coverage, lastSide.current) : null;

  useLayoutEffect(() => {
    if (tool) lastSide.current = tool.side;
  });

  if (!anchor) return null;

  const dark = settings.theme === 'dark' || (settings.theme === 'system' && sysDark);
  const place = panelPos
    ? placeDraggedPanel(panelPos, PANEL_W, vp)
    : placePanel(tool, toolSize, PANEL_W, vp);
  // Tooltips open toward the composer: the panel sits on the other side and
  // would hide them.
  const tipSide = tool?.side === 'below' ? 'up' : 'down';

  return (
    <div className={`pl-layer pl-theme ${dark ? 'pl-dark' : 'pl-light'}`}>
      <Toolbar
        innerRef={toolEl}
        tipSide={tipSide}
        // Kept mounted while the composer is off screen so it stays measured.
        style={
          tool ? { left: tool.left, top: tool.top } : { left: 0, top: 0, visibility: 'hidden' }
        }
      />
      {cardOpen && (
        <Card
          grows={place.bottom !== undefined ? 'up' : 'down'}
          style={{
            left: place.left,
            top: place.top,
            bottom: place.bottom,
            width: place.width,
            maxHeight: place.maxHeight,
          }}
        />
      )}
    </div>
  );
}
