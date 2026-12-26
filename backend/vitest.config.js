import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/**/*.test.js'], setupFiles: ['tests/env.js'], fileParallelism: false, testTimeout: 20_000 },
});
