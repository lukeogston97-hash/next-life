// A few frames of people moving, for checking the walk and run: node tools/frames.mjs [count]
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const site = await createServer({ server: { port: 5198 }, logLevel: 'error' });
await site.listen();
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
page.on('pageerror', (e) => console.log('error', e.message));
await page.goto(`${site.resolvedUrls.local[0]}?time=10:00&quality=medium&lineup=move`);
await page.waitForFunction(() => window.__nl?.ready, null, { timeout: 180_000 });
await page.waitForTimeout(3000);
const n = Number(process.argv[2] || 6);
for (let i = 0; i < n; i++) {
  await page.screenshot({ path: `tools/out/frame-${i}.png`, clip: { x: 330, y: 140, width: 560, height: 560 } });
  await page.waitForTimeout(170);
}
await browser.close();
await site.close();
process.exit(0);
