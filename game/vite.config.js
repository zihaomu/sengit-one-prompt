import { cityAssets } from './pack-city.mjs';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cityAssets()],
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4180, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
