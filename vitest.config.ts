import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/protocol/tests/**/*.test.ts',
      'tests/integration/**/*.test.ts',
    ],
  },
});
