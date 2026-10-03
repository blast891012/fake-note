import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // The Notes app, plus standalone motion pages: /motion.html (test) and /practice.html (practice).
      input: {
        main: resolve(__dirname, 'index.html'),
        motion: resolve(__dirname, 'motion.html'),
        practice: resolve(__dirname, 'practice.html'),
      },
    },
  },
});
