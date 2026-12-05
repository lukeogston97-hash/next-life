// Puts the site together for Cloudflare Pages after the test copy is built into dist/test/:
// the release copy (release/, saved at the last release) goes at the root, with site/ (headers, robots.txt).
import { cpSync, existsSync } from 'node:fs';

if (!existsSync('dist/test/index.html')) throw new Error('Build the test copy first (dist/test/ is missing).');
cpSync('release', 'dist', { recursive: true });
cpSync('site', 'dist', { recursive: true });
console.log('Site ready: release copy at /, test copy at /test/');
