import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config';

export default defineConfig({
  plugins: [react(), tailwindcss(), crx({ manifest })],
  build: {
    rollupOptions: {
      // Local AI host page: not in the manifest, opened at runtime via chrome.offscreen.
      input: { offscreen: 'src/offscreen/offscreen.html' },
    },
  },
});
