import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' so Electron can load dist/index.html via file:// in production
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
  },
});
