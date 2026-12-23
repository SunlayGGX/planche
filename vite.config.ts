import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // the same build runs inside the desktop app and under any web folder
  plugins: [react()],
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 10000 }, // icon sets are big, and loaded only when opened
  server: { port: 5199, strictPort: true },
});
