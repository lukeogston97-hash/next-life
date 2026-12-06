// Screenshots of the game in Chrome, at phone and computer sizes and at several times of day.
// Usage: npm run screens [-- --only=desktop-1200] [-- --times=12:00,22:00] [-- --gl=webgpu] [-- --open=Settings]
//   [-- --play=1]  also make a person, walk, and switch view (runs the server on this computer too)
//   [-- --play=1 --skip=30]  then as if 30 hours had passed while away, and play again (to see the needs drop)
//   [-- --extra=lineup=1]  adds something to the address
// The game draws with WebGL 2 unless ?gl=webgpu. Headless Chrome here can't show a WebGPU canvas in screenshots.
// Saves to tools/out/ and prints any page errors. Uses the Chrome on this computer (CHROME=path to change it).
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const W = JSON.parse(readFileSync(new URL('../content/words.json', import.meta.url)));

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || '1']; }));
const chrome = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
if (!chrome) throw new Error('No Chrome found. Set CHROME=/path/to/chrome');

const sizes = [
  { name: 'desktop', width: 1440, height: 900, scale: 1, quality: 'high' },
  { name: 'phone', width: 390, height: 844, scale: 2, quality: 'medium', mobile: true },
];
const times = (args.times || '12:00,18:40,19:25,23:00').split(',');

// Playing needs the game's server: run it on this computer, starting empty each time.
// (If one is already running on 8787, stop it first: npm run server uses the same port.)
let gameServer = null;
const stopGameServer = () => {
  if (!gameServer) return;
  try {
    process.kill(-gameServer.pid, 'SIGTERM');
  } catch {
    // already gone
  }
  gameServer = null;
};
process.on('exit', stopGameServer);
process.on('uncaughtException', (err) => {
  console.error(err);
  stopGameServer();
  process.exit(1);
});
const serverState = mkdtempSync(join(tmpdir(), 'nl-screens-'));
if (args.play) {
  // Its own process group, so stopping it stops wrangler's helpers too.
  gameServer = spawn('npx', ['wrangler', 'dev', '--port', '8787', '--ip', '127.0.0.1', '--var', 'DEV:1', '--persist-to', serverState, '--show-interactive-dev-session=false'], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await fetch('http://127.0.0.1:8787/').then((r) => r.ok, () => false)) break;
  }
}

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
      // A new player: Play opens the creation screen. Make a woman, then walk forward and switch view.
      await page.getByRole('button', { name: W.home.play }).click();
      await page.waitForSelector('.create-panel', { timeout: 60_000 });
      await page.getByRole('button', { name: W.create.female, exact: true }).click();
      await page.waitForTimeout(3500);
      await page.getByRole('textbox', { name: W.create.name }).fill('Ada');
      await page.screenshot({ path: `tools/out/${name}-create.png` });
      await page.getByRole('button', { name: W.create.begin }).click();
      await page.waitForFunction(() => window.__nl.screen === 'play', null, { timeout: 60_000 });
      await page.waitForTimeout(2500);
      const before = await page.evaluate(() => window.__nl.where());
      await page.screenshot({ path: `tools/out/${name}-play.png` });
      if (size.mobile) {
        // Inspecting: only what's within reach (the ground at your feet, here) can be inspected. Tapping
        // it brings up its menu, and Inspect shows its name. Far away things (up the screen) can't be.
        const target = await page.evaluate((names) => {
          for (let y = 0.97; y > 0.4; y -= 0.03) {
            for (let x = 0.3; x < 0.7; x += 0.05) {
              const kind = window.__nl.inspect(innerWidth * x, innerHeight * y);
              if (kind && names[kind]) return { kind, x: innerWidth * x, y: innerHeight * y };
            }
          }
          return null;
        }, W.things);
        const far = await page.evaluate(() => window.__nl.inspect(innerWidth * 0.5, innerHeight * 0.3));
        if (far) errors.push(`inspect: something far away could be inspected (${far})`);
        if (!target) errors.push('inspect: nothing within reach on screen');
        else {
          await page.evaluate(({ x, y }) => {
            const el = document.querySelector('.play-surface');
            const fire = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
            fire('pointerdown');
            fire('pointerup');
          }, target);
          await page.waitForTimeout(400);
          await page.screenshot({ path: `tools/out/${name}-menu.png` });
          await page.locator('.tap-action').tap({ timeout: 5000 }).catch(() => errors.push('inspect: no menu after tapping'));
          await page.waitForTimeout(400);
          const shown = await page.locator('.seen').innerText().catch(() => '');
          console.log(`  inspect: tapped ${target.kind}, then Inspect, shows "${shown}"`);
          if (shown !== (W.things[target.kind] ?? target.kind)) errors.push(`inspect: tapped ${target.kind} but it shows "${shown}"`);
          await page.screenshot({ path: `tools/out/${name}-inspect.png` });
        }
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
      await page.screenshot({ path: `tools/out/${name}-third.png` });
      await page.getByRole('button', { name: W.play.switchView }).click();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `tools/out/${name}-first.png` });
      if (size.mobile) {
        // Look down at your own body (drag on the right half).
        await page.evaluate(async () => {
          const el = document.querySelector('.play-surface');
          const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true }));
          const x = innerWidth * 0.75;
          fire('pointerdown', x, innerHeight * 0.3);
          for (let i = 1; i <= 10; i++) {
            fire('pointermove', x, innerHeight * (0.3 + i * 0.05));
            await new Promise((r) => setTimeout(r, 30));
          }
          fire('pointerup', x, innerHeight * 0.8);
        });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `tools/out/${name}-first-down.png` });
      }
      // Headless Chrome draws only a few frames a second here, so check the direction, not the distance.
      const [fx, fz] = [-Math.sin(before.yaw), -Math.cos(before.yaw)];
      const [dx, dz] = [after.x - before.x, after.z - before.z];
      const ahead = dx * fx + dz * fz;
      const aside = Math.abs(dx * fz - dz * fx);
      console.log(`  play: from ${JSON.stringify(before)} to ${JSON.stringify(after)}, ${ahead.toFixed(2)} m forward`);
      if (!(ahead > 0.05) || aside > ahead * 0.5) errors.push('pressing forward did not walk you forward');
      await page.getByRole('button', { name: W.play.menu }).click();
      await page.waitForTimeout(500);
      const home = await page.evaluate(() => window.__nl.where());
      if (home.mode !== 'home') errors.push('Menu did not go back to the home screen');
      if (args.skip) {
        // The server's test-only time skip, as if that many hours had passed while away; then play again.
        const token = await page.evaluate(() => localStorage.getItem('nl.test.device'));
        const skipped = await fetch('http://127.0.0.1:8787/v1/test/dev/skip', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ hours: Number(args.skip) }),
        });
        if (!skipped.ok) errors.push(`time skip: ${skipped.status}`);
        await page.getByRole('button', { name: W.home.play }).click();
        await page.waitForFunction(() => ['play', 'dead'].includes(window.__nl.screen), null, { timeout: 60_000 });
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `tools/out/${name}-skip.png` });
      }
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
stopGameServer();
await new Promise((r) => setTimeout(r, 800));
rmSync(serverState, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
