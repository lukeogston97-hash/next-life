import { defineConfig } from 'vitest/config';

// Two copies of the game on one Cloudflare Pages site (like Pocket Life):
// - the test copy, built from the latest code on every push, at /test/   (npm run build)
// - the release copy, built only when Luke says release, at /           (npm run release, saved in release/)
// "--mode release" makes the release copy; anything else is the test copy and shows "(test N)".
export default defineConfig(({ mode }) => ({
  define: {
    __NL_CHANNEL__: JSON.stringify(mode === 'release' ? 'release' : 'test'),
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
}));
