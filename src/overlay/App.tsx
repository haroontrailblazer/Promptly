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

/** Samples a grid of points over `spot` and checks what the page has there. */
function coversPageControls(spot: Box, host: Element | null): boolean {
  const xs: number[] = [];
  for (let x = spot.left + 4; x < spot.right - 4; x += 24) xs.push(x);
  xs.push(spot.right - 4);
  const ys = [spot.top + 9, spot.bottom - 9];
  for (const y of ys) {
    for (const x of xs) {
      const hit = document.elementsFromPoint(x, y).find((el) => el !== host);
      if (hit?.closest(PAGE_CONTROL)) return true;
    }
  }
  return false;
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
  const { anchor, cardOpen, settings, panelPos, tab } = useOverlayStore();
  const toolEl = useRef<HTMLDivElement | null>(null);
  const cardEl = useRef<HTMLDivElement | null>(null);
  const toolSize = useSize(toolEl, { width: 236, height: 38 }, anchor !== null);
  const [panelH, setPanelH] = useState(420);
  const [vp, setVp] = useState(viewportSize);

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

  // Measure the panel's full content height, even while it is capped and
  // scrolling, so placement can choose the side with room for all of it.
  useLayoutEffect(() => {
    const card = cardEl.current;
    const body = card?.querySelector<HTMLElement>('.pl-panel-body');
    const inner = card?.querySelector<HTMLElement>('.pl-panel-inner');
    if (!cardOpen || !card || !body || !inner) return;
    const update = () => setPanelH(card.offsetHeight - body.clientHeight + body.scrollHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [cardOpen, tab]);

  if (!anchor) return null;

  const dark = settings.theme === 'dark' || (settings.theme === 'system' && sysDark);
  const host = document.querySelector('promptly-root');
  const isFree = (spot: Box) => {
    try {
      return !coversPageControls(spot, host);
    } catch {
      return true;
    }
  };

  const tool = placeToolbar(anchor, toolSize, vp, isFree);
  const toolBox: Box | null = tool && {
    left: tool.left,
    top: tool.top,
    right: tool.left + toolSize.width,
    bottom: tool.top + toolSize.height,
  };
  const panel = { width: PANEL_W, height: panelH };
  const place = panelPos
    ? placeDraggedPanel(panelPos, panel, vp)
    : placePanel(anchor, toolBox, panel, vp);

  return (
    <div className={`pl-layer pl-theme ${dark ? 'pl-dark' : 'pl-light'}`}>
      <Toolbar
        innerRef={toolEl}
        // Kept mounted while the prompt box is off screen so it stays measured.
        style={tool ?? { left: 0, top: 0, visibility: 'hidden' }}
      />
      {cardOpen && (
        <Card
          innerRef={cardEl}
          style={{
            left: place.left,
            top: place.top,
            width: place.width,
            maxHeight: place.maxHeight,
          }}
        />
      )}
    </div>
  );
}
