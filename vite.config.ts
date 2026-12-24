import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlinePwaPlugin } from './scripts/offlinePwaPlugin';

export default defineConfig({
  plugins: [react(), offlinePwaPlugin()],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION || 'dev'),
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
