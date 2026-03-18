import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    alias: {
      '@acp-web/protocol': '/packages/protocol/src',
      '@acp-web/ui': '/packages/ui/src',
    },
  },
});
