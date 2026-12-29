import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: 'test/build.ts',
    // Tests start real programs. A busy computer may be slow, and that is not a failure.
    testTimeout: 180_000,
    hookTimeout: 180_000,
    // Most of the time goes into waiting for OpenSpec. Each test has a folder of its own, so they can
    // run side by side. The limits are fixed, because each of them starts up to five programs.
    sequence: { concurrent: true },
    maxWorkers: 6,
    maxConcurrency: 3,
  },
});
