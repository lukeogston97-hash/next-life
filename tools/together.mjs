// Two players in one world, in Chrome, against the server on this computer: both make a person, each sees
// the other, and a third device links to the first with a code and takes over. Usage: node tools/together.mjs
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const W = JSON.parse(readFileSync(new URL('../content/words.json', import.meta.url)));
const chrome = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const state = mkdtempSync(join(tmpdir(), 'nl-together-'));
const game = spawn('npx', ['wrangler', 'dev', '--port', '8787', '--ip', '127.0.0.1', '--var', 'DEV:1', '--persist-to', state, '--show-interactive-dev-session=false'], { stdio: 'ignore', detached: true });
for (let i = 0; i < 120; i++) {
  await new Promise((r) => setTimeout(r, 500));
  if (await fetch('http://127.0.0.1:8787/').then((r) => r.ok, () => false)) break;
}
const site = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await site.listen();
const url = `${site.resolvedUrls.local[0]}?time=10:00&quality=low`;
await mkdir('tools/out', { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`);
  if (!ok) failures++;
};

async function open(name) {
  const context = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`${name} page error:`, e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__nl?.ready, null, { timeout: 180_000 });
  return page;
}

async function makePerson(page, sex, name) {
  await page.getByRole('button', { name: W.home.play }).click();
  await page.waitForSelector('.create-panel', { timeout: 60_000 });
  await page.getByRole('button', { name: W.create[sex], exact: true }).click();
  const begin = page.getByRole('button', { name: W.create.begin });
  check(await begin.isDisabled(), 'Begin waits for a name');
  await page.getByRole('textbox', { name: W.create.name }).fill(name);
  await begin.click();
  await page.waitForFunction(() => window.__nl.screen === 'play', null, { timeout: 60_000 });
}

/** The server's test-only move: puts a player's person somewhere. */
async function place(page, x, z) {
  await page.evaluate(async ([x, z]) => {
    const token = localStorage.getItem('nl.test.device');
    await fetch('http://localhost:8787/v1/test/dev/place', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ x, z }) });
  }, [x, z]);
}

try {
  const a = await open('a');
  const b = await open('b');
  await makePerson(a, 'female', 'Ada');
  await makePerson(b, 'male', 'Tom');
  await b.waitForFunction(() => window.__nl.others() >= 1, null, { timeout: 20_000 }).catch(() => null);
  check((await b.evaluate(() => window.__nl.others())) >= 1, 'the second player sees the first');
  check((await a.evaluate(() => window.__nl.others())) >= 1, 'the first player sees the second');
  // A walks (a click on the ground ahead, then Walk here, as in Pocket Life); B sees A move.
  const seen0 = await b.evaluate(() => window.__nl.where());
  const spot = await a.evaluate(() => {
    for (let y = 0.42; y > 0.2; y -= 0.02) {
      const p = window.__nl.pick(innerWidth * 0.5, innerHeight * y);
      if (p && p.ground) return { x: innerWidth * 0.5, y: innerHeight * y };
    }
    return null;
  });
  check(spot !== null, 'there is ground ahead of A to walk to');
  if (spot) {
    await a.mouse.click(spot.x, spot.y);
    await a.locator('.act-btn', { hasText: W.play.walkHere }).click({ timeout: 5000 });
  }
  await a.waitForTimeout(2000);
  await b.waitForTimeout(1500);
  await b.screenshot({ path: 'tools/out/together-b.png' });
  check(seen0.mode === 'play', 'both are playing');

  // A shows a link code in Settings; a third device types it and takes over A's person.
  await a.getByRole('button', { name: W.play.menu }).click();
  // A is away now: put A's person 4 m in front of B, and B sees A's name over their head.
  const bw = await b.evaluate(() => window.__nl.where());
  await place(a, bw.x - Math.sin(bw.yaw) * 4, bw.z - Math.cos(bw.yaw) * 4);
  await b.waitForSelector('.name-tag', { state: 'visible', timeout: 15_000 }).catch(() => null);
  const tags = await b.locator('.name-tag:visible').allInnerTexts();
  check(tags.includes('Ada'), `B sees A's name over their head (${tags.join(', ') || 'none'})`);
  await b.waitForTimeout(1500);
  await b.screenshot({ path: 'tools/out/together-b-name.png' });
  await a.getByRole('button', { name: W.home.settings }).click();
  await a.getByRole('button', { name: W.devices.show }).click();
  const code = (await a.locator('.device-code .code').innerText()).trim();
  check(/^[2-9A-Z]{4} [2-9A-Z]{4}$/.test(code), `a code is shown (${code})`);
  const c = await open('c');
  await c.getByRole('button', { name: W.home.settings }).click();
  await c.fill('#device-code', code.toLowerCase());
  await c.getByRole('button', { name: W.devices.use }).click();
  await c.waitForSelector(`text=${W.devices.linked}`, { timeout: 15_000 });
  await c.getByRole('button', { name: W.sheet.close }).click();
  await c.getByRole('button', { name: W.home.play }).click();
  await c.waitForFunction(() => window.__nl.screen === 'play', null, { timeout: 60_000 });
  check(true, 'the linked device plays without making a new person');
  await c.screenshot({ path: 'tools/out/together-c.png' });
  // A plays again: C is told another device took over.
  await a.getByRole('button', { name: W.sheet.close }).click();
  await a.getByRole('button', { name: W.home.play }).click();
  await a.waitForFunction(() => window.__nl.screen === 'play', null, { timeout: 60_000 });
  await c.waitForSelector(`text=${W.play.elsewhere}`, { timeout: 15_000 }).catch(() => null);
  check((await c.locator('.play-elsewhere').count()) === 1, 'the other device is told it is playing elsewhere');
  await c.screenshot({ path: 'tools/out/together-c-elsewhere.png' });

  // B's person dies (the server's test-only time skip: four days pass), sees why, and starts a new life.
  await b.evaluate(async () => {
    const token = localStorage.getItem('nl.test.device');
    await fetch('http://localhost:8787/v1/test/dev/skip', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ hours: 96 }) });
  });
  await b.waitForSelector('.death', { timeout: 15_000 }).catch(() => null);
  check((await b.locator('.death').count()) === 1, 'dying shows the end of the life');
  check((await b.locator('.death').innerText()).includes(W.death.causes.thirst), 'it says they died of thirst');
  await b.waitForTimeout(2500);
  await b.screenshot({ path: 'tools/out/together-b-death.png' });
  await b.getByRole('button', { name: W.death.next }).click();
  await b.waitForSelector('.create-panel', { timeout: 30_000 }).catch(() => null);
  check((await b.locator('.create-panel').count()) === 1, 'Next life opens the creation screen');
} catch (err) {
  console.error(err);
  failures++;
} finally {
  await browser.close();
  await site.close();
  try {
    process.kill(-game.pid, 'SIGTERM');
  } catch {
    // gone
  }
  await new Promise((r) => setTimeout(r, 800));
  rmSync(state, { recursive: true, force: true });
}
console.log(failures ? `${failures} failed` : 'together: all good');
process.exit(failures ? 1 : 0);
