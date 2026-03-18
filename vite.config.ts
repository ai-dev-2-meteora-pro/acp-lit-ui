import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig({
  plugins: [tailwindcss()],
  root: 'dev',
  resolve: {
    alias: {
      '@acp-web/protocol': resolve(__dirname, 'packages/protocol/src/index.ts'),
      '@acp-web/ui': resolve(__dirname, 'packages/ui/src/index.ts'),
    },
  },
  server: {
    port: 3000,
    open: true,
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
  },
});
