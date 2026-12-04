import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Changes whenever any model, texture or sound does, so browsers never mix old files with new code. */
const assetVersion = () => {
  const h = createHash('md5');
  for (const f of (readdirSync('public/assets', { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => `${e.parentPath}/${e.name}`).sort()) h.update(f).update(readFileSync(f));
  return h.digest('hex').slice(0, 8);
};

export default defineConfig({
  plugins: [react()],
  define: { __ASSETS__: JSON.stringify(assetVersion()) },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true,
      },
    },
  },
});
