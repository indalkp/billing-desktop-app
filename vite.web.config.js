import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Separate build for the full-parity read-only web dashboard (web-dashboard/) — reuses this
// project's existing React/react-router-dom install and a handful of presentational components
// from src/, but is otherwise independent of the Electron app and deployed separately (GitHub
// Pages), not packaged into the desktop .exe.
export default defineConfig({
  root: 'web-dashboard',
  plugins: [react()],
  base: './',
  build: {
    outDir: '../web-dashboard-dist',
    emptyOutDir: true,
  },
});
