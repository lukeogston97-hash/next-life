// Screenshots of the game in Chrome, at phone and computer sizes and at several times of day.
// Usage: npm run screens [-- --only=desktop-1200] [-- --times=12:00,22:00] [-- --gl=webgpu] [-- --open=Settings]
//   [-- --play=1]  also make a person, tap to walk and inspect something (runs the server on this computer too)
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
    // Playing on a computer here draws a frame every few seconds on High, too slowly for a click to count
    // as a tap (pressed and let go within half a second), so the computer plays on Low.
    const quality = args.play && !size.mobile ? 'low' : size.quality;
    await page.goto(`${url}?time=${time}&quality=${quality}${args.gl ? `&gl=${args.gl}` : ''}${args.extra ? `&${args.extra}` : ''}`);
    try {
      await page.waitForFunction(() => window.__nl && (window.__nl.ready || window.__nl.errors.length), null, { timeout: 180_000 });
    } catch {
      errors.push('timed out waiting for the world');
    }
    await page.waitForTimeout(Number(args.wait || 2500));
    const status = await page.evaluate(() => window.__nl);
    await page.screenshot({ path: `tools/out/${name}.png` });
    if (args.play) {
      // A new player: Play opens the creation screen. Make a woman, then tap to walk and inspect, as in
      // Pocket Life: a tap on the ground opens Walk here; a tap on a thing opens its menu, and Inspect
      // walks over if it's out of reach, then says what it is over it.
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
      // A real tap (or click) on the play screen, at x, y.
      const tap = (x, y) => (size.mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      // Walking: the ground a few metres ahead (above your person on the screen).
      const ground = await page.evaluate(() => {
        for (let y = 0.42; y > 0.2; y -= 0.02) {
          const p = window.__nl.pick(innerWidth * 0.5, innerHeight * y);
          if (p && p.ground) return { x: innerWidth * 0.5, y: innerHeight * y, at: p };
        }
        return null;
      });
      if (!ground) errors.push('walk: no ground ahead on screen');
      else {
        // One tap: Walk here, and a faint ring where you'd go. (A double tap walks straight there, but
        // headless Chrome here draws too slowly to tap twice quickly enough, so this uses Walk here.)
        await tap(ground.x, ground.y);
        await page.waitForTimeout(120);
        await page.screenshot({ path: `tools/out/${name}-walkhere.png` });
        await page.locator('.act-btn', { hasText: W.play.walkHere }).click({ timeout: 5000 }).catch(() => errors.push('walk: no Walk here after tapping the ground'));
        await page.waitForTimeout(3000);
      }
      const after = await page.evaluate(() => window.__nl.where());
      await page.screenshot({ path: `tools/out/${name}-third.png` });
      // Headless Chrome draws only a few frames a second here, so check the direction, not the distance.
      if (ground) {
        const [wx, wz] = [ground.at.x - before.x, ground.at.z - before.z];
        const wl = Math.hypot(wx, wz) || 1;
        const ahead = ((after.x - before.x) * wx + (after.z - before.z) * wz) / wl;
        console.log(`  walk: from ${before.x.toFixed(2)}, ${before.z.toFixed(2)} towards ${ground.at.x.toFixed(2)}, ${ground.at.z.toFixed(2)}: ${ahead.toFixed(2)} m on`);
        if (!(ahead > 0.1)) errors.push('Walk here did not walk you there');
      }
      // Inspecting: a tap on a thing with a name opens its menu; Inspect gets within reach, then says it.
      const thing = await page.evaluate((names) => {
        let best = null;
        for (let y = 0.15; y < 0.9; y += 0.03) {
          for (let x = 0.08; x < 0.92; x += 0.04) {
            const p = window.__nl.pick(innerWidth * x, innerHeight * y);
            if (p && !p.ground && names[p.kind] && (!best || p.distance < best.at.distance)) best = { x: innerWidth * x, y: innerHeight * y, at: p };
          }
        }
        return best;
      }, W.things);
      if (!thing) errors.push('inspect: nothing to tap on screen');
      else {
        await tap(thing.x, thing.y);
        await page.waitForTimeout(400);
        await page.screenshot({ path: `tools/out/${name}-menu.png` });
        const inspect = page.locator('.act-btn', { hasText: W.play.inspect });
        await inspect.click({ timeout: 5000 }).catch(() => errors.push('inspect: no menu after tapping a thing'));
        const shown = await page.locator('.thing-tag').innerText({ timeout: 40_000 }).catch(() => '');
        console.log(`  inspect: tapped ${thing.at.kind} ${thing.at.distance.toFixed(1)} m from the camera, then Inspect, shows "${shown}"`);
        if (shown !== W.things[thing.at.kind]) errors.push(`inspect: tapped ${thing.at.kind} but it shows "${shown}"`);
        await page.screenshot({ path: `tools/out/${name}-inspect.png` });
      }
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
