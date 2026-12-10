import { createRoot } from 'react-dom/client';
import { App } from './App';
import tokens from '../design/tokens.css?inline';
import components from '../design/components.css?inline';
import css from './overlay.css?inline';

let mounted = false;

export function mountOverlay(): void {
  if (mounted || document.querySelector('promptly-root')) return;
  mounted = true;
  const host = document.createElement('promptly-root');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  // Design system first, overlay layout on top — same order as the popup.
  style.textContent = `${tokens}\n${components}\n${css}`;
  shadow.appendChild(style);
  const rootEl = document.createElement('div');
  shadow.appendChild(rootEl);
  document.documentElement.appendChild(host);
  createRoot(rootEl).render(<App />);
}
