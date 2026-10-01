import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // The Notes app, plus a standalone motion-detection test page at /motion.html.
      input: {
        main: resolve(__dirname, 'index.html'),
        motion: resolve(__dirname, 'motion.html'),
      },
    },
  },
});
