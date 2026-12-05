import { defineConfig } from 'vitest/config';

// One page, built into dist/ for Cloudflare Pages. The test branch is the test link, main is the release link.
export default defineConfig({
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
