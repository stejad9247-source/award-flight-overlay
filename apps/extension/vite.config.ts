import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';

function copyPublicAssets() {
  return {
    name: 'copy-public-assets',
    closeBundle() {
      const dist = resolve(__dirname, 'dist');
      mkdirSync(dist, { recursive: true });
      for (const file of ['manifest.json', 'privacy.html']) {
        const src = resolve(__dirname, 'public', file);
        if (existsSync(src)) copyFileSync(src, resolve(dist, file));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), copyPublicAssets()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: resolve(__dirname, 'src/background.ts'),
        'content-google-flights': resolve(__dirname, 'src/content/google-flights.ts'),
        sidepanel: resolve(__dirname, 'src/sidepanel/index.html'),
        popup: resolve(__dirname, 'src/popup/index.html'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
