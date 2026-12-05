// Screenshots of the home screen in Chrome, at phone and computer sizes and at several times of day.
// Usage: npm run screens [-- --only=desktop-1200] [-- --times=12:00,22:00] [-- --gl=webgpu] [-- --open=Settings] [-- --play=1]
// The game draws with WebGL 2 unless ?gl=webgpu. Headless Chrome here can't show a WebGPU canvas in screenshots.
// Saves to tools/out/ and prints any page errors. Uses the Chrome on this computer (CHROME=path to change it).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || '1']; }));
const chrome = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!chrome) throw new Error('No Chrome found. Set CHROME=/path/to/chrome');

const sizes = [
  { name: 'desktop', width: 1440, height: 900, scale: 1, quality: 'high' },
  { name: 'phone', width: 390, height: 844, scale: 2, quality: 'medium', mobile: true },
];
const times = (args.times || '12:00,18:40,19:25,23:00').split(',');

const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
await mkdir('tools/out', { recursive: true });

const browser = await chromium.launch({
  executablePath: chrome,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
});
let failed = false;
for (const size of sizes) {
  for (const time of times) {
    const name = `${size.name}-${time.replace(':', '')}`;
    if (args.only && !name.startsWith(args.only)) continue;
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.scale,
      isMobile: !!size.mobile,
      hasTouch: !!size.mobile,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('favicon.ico') && errors.push(`${r.status()} ${r.url()}`));
    const started = Date.now();
    await page.goto(`${url}?time=${time}&quality=${size.quality}${args.gl ? `&gl=${args.gl}` : ''}${args.extra ? `&${args.extra}` : ''}`);
    try {
      await page.waitForFunction(() => window.__nl && (window.__nl.ready || window.__nl.errors.length), null, { timeout: 180_000 });
    } catch {
      errors.push('timed out waiting for the world');
    }
    await page.waitForTimeout(Number(args.wait || 2500));
    const status = await page.evaluate(() => window.__nl);
    await page.screenshot({ path: `tools/out/${name}.png` });
    if (args.play) {
      // Into the world: walk forward for a moment, then switch to third person.
      const before = await page.evaluate(() => window.__nl.where());
      await page.getByRole('button', { name: 'Play' }).click();
      await page.waitForTimeout(800);
      if (size.mobile) {
        await page.evaluate(async () => {
          const el = document.querySelector('.play-surface');
          const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
          fire('pointerdown', 90, 640);
          fire('pointermove', 90, 590);
          await new Promise((r) => setTimeout(r, 2500));
          fire('pointerup', 90, 590);
        });
      } else {
        await page.keyboard.down('KeyW');
        await page.waitForTimeout(2500);
        await page.keyboard.up('KeyW');
      }
      const after = await page.evaluate(() => window.__nl.where());
      await page.screenshot({ path: `tools/out/${name}-first.png` });
      await page.getByRole('button', { name: 'Switch view' }).click();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `tools/out/${name}-third.png` });
      // Headless Chrome draws only a few frames a second here, so check the direction, not the distance.
      const [fx, fz] = [-Math.sin(before.yaw), -Math.cos(before.yaw)];
      const [dx, dz] = [after.x - before.x, after.z - before.z];
      const ahead = dx * fx + dz * fz;
      const aside = Math.abs(dx * fz - dz * fx);
      console.log(`  play: from ${JSON.stringify(before)} to ${JSON.stringify(after)}, ${ahead.toFixed(2)} m forward`);
      if (!(ahead > 0.05) || aside > ahead * 0.5) errors.push('pressing forward did not walk you forward');
      await page.getByRole('button', { name: 'Menu' }).click();
      await page.waitForTimeout(500);
      const home = await page.evaluate(() => window.__nl.where());
      if (home.mode !== 'home') errors.push('Menu did not go back to the home screen');
    }
    if (args.open) {
      await page.getByRole('button', { name: args.open }).click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `tools/out/${name}-${args.open.replace(/\W+/g, '').toLowerCase()}.png` });
    }
    const all = [...errors, ...(status?.errors ?? [])];
    console.log(`${name}: ${((Date.now() - started) / 1000).toFixed(1)} s, ${status?.backend || 'no world'}${all.length ? `, ERRORS:\n  ${all.join('\n  ')}` : ''}`);
    if (all.length) failed = true;
    await page.close();
  }
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
