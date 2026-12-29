import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: 'test/build.ts',
    // Tests start real programs. A busy computer may be slow, and that is not a failure. So this limit
    // only ends a test that hangs, and is far above what any of them needs.
    testTimeout: 600_000,
    hookTimeout: 600_000,
    // Most of the time goes into waiting for OpenSpec. Each test has a folder of its own, so they can
    // run side by side. Each of them starts up to five programs, so a small computer, such as those of
    // GitHub with two to four cores, gets fewer at the same time.
    sequence: { concurrent: true },
    maxWorkers: Math.min(6, Math.max(1, Math.floor(availableParallelism() / 2))),
    maxConcurrency: 3,
  },
});
