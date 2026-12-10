import { defineManifest } from '@crxjs/vite-plugin';
import { ALLOWED_MATCHES } from './src/adapters/hosts';
import pkg from './package.json';

export default defineManifest((env) => ({
  manifest_version: 3,
  name: 'Promptly',
  // One version everywhere: Chrome, the popup header and the GitHub release.
  version: pkg.version,
  description: 'Grammarly for AI prompts — analyze and improve prompts before you send them.',
  icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
  action: { default_popup: 'src/popup/index.html' },
  options_ui: { page: 'src/options/index.html', open_in_tab: true },
  background: { service_worker: 'src/background/service-worker.ts', type: 'module' },
  content_scripts: [
    {
      matches: env.mode === 'e2e' ? [...ALLOWED_MATCHES, 'http://localhost/*'] : ALLOWED_MATCHES,
      js: ['src/content/main.ts'],
      run_at: 'document_idle',
    },
  ],
  // offscreen: hidden page that runs the Local AI model (WebGPU).
  permissions: ['storage', 'activeTab', 'offscreen'],
  // Local AI compiles ONNX Runtime's bundled WebAssembly.
  content_security_policy: {
    extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
  },
  optional_host_permissions: [
    'https://api.anthropic.com/*',
    'https://api.openai.com/*',
    'http://localhost/*',
  ],
  commands: {
    'toggle-card': {
      suggested_key: { default: 'Ctrl+Shift+P' },
      description: 'Toggle the Promptly card',
    },
  },
}));
