// The budget check: how much the game draws each frame, at each quality, from the views that cost the
// most. Fails if any goes over its budget, so the game stays smooth on phones as the world grows.
// Usage: npm run budget [-- --only=medium]
// Uses Chrome on this computer, drawing in software, so it measures what's drawn, not how fast.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';

// Triangles and draw calls a frame (shadows included). Medium is what most phones get.
const BUDGET = {
  low: { triangles: 450_000, draws: 60 },
  medium: { triangles: 1_000_000, draws: 110 },
  high: { triangles: 3_000_000, draws: 180 },
};
const VIEWS = {
  home: '',
  forest: '&look=forest',
  edge: '&look=edge',
  floor: '&look=floor',
};

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || '1']; }));
const chrome = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!chrome) throw new Error('No Chrome found. Set CHROME=/path/to/chrome');
const server = await createServer({ server: { port: 5196, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let over = false;
for (const [quality, budget] of Object.entries(BUDGET)) {
  if (args.only && args.only !== quality) continue;
  for (const [view, extra] of Object.entries(VIEWS)) {
    const page = await browser.newPage({ viewport: quality === 'high' ? { width: 1440, height: 900 } : { width: 390, height: 844 } });
    await page.goto(`${url}?time=12:00&quality=${quality}&fps=1${extra}`);
    await page.waitForFunction(() => window.__nl && (window.__nl.ready || window.__nl.errors.length), null, { timeout: 180_000 });
    // A few frames, so trees, ferns and rocks have been sorted for where the camera is.
    await page.waitForTimeout(4000);
    const drawn = await page.evaluate(() => window.__nlDrawn());
    const fits = drawn.triangles <= budget.triangles && drawn.draws <= budget.draws;
    if (!fits) over = true;
    console.log(`${fits ? 'ok  ' : 'OVER'} ${quality.padEnd(6)} ${view.padEnd(6)} ${String(Math.round(drawn.triangles / 1000)).padStart(5)}k of ${budget.triangles / 1000}k triangles, ${String(drawn.draws).padStart(3)} of ${budget.draws} draws`);
    await page.close();
  }
}
await browser.close();
await server.close();
if (over) {
  console.log('Over budget: draw less (see docs/working.md, Keeping it smooth).');
  process.exit(1);
}
