import { defineConfig } from 'vitest/config';

// One page, built into dist/ for Cloudflare Pages. The test branch is the test link, main is the release link.
// Cloudflare tells the build which branch it's building (WORKERS_CI_BRANCH for Workers Builds,
// CF_PAGES_BRANCH for Pages); the page shows "(test N)" on anything but main.
export default defineConfig({
  define: {
    __NL_BRANCH__: JSON.stringify(process.env.WORKERS_CI_BRANCH || process.env.CF_PAGES_BRANCH || 'local'),
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
