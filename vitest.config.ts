import { defineConfig, type Plugin } from 'vitest/config';
import { resolve } from 'path';
import { existsSync } from 'fs';

/**
 * Resolve `.js` imports to `.ts` files in the vitest/vite context.
 * TypeScript convention: import `./foo.js` but file is `./foo.ts`.
 */
function tsExtensionResolverPlugin(): Plugin {
  return {
    name: 'ts-extension-resolver',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer) return null;
      if (!source.startsWith('.')) return null;
      if (!source.endsWith('.js') && !source.endsWith('.mjs')) return null;

      const dir = resolve(importer, '..');
      const tsPath = resolve(dir, source.replace(/\.js$/, '.ts').replace(/\.mjs$/, '.mts'));
      if (existsSync(tsPath)) {
        return tsPath;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [tsExtensionResolverPlugin()],
  resolve: {
    alias: {
      '@acp-web/protocol': resolve(__dirname, 'packages/protocol/src/index.ts'),
      '@acp-web/ui': resolve(__dirname, 'packages/ui/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: [
      'packages/*/tests/**/*.test.ts',
      'tests/integration/**/*.test.ts',
    ],
    exclude: [
      '**/node_modules/**',
      'tests/e2e/**',
    ],
  },
});
