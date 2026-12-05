// Runs the server on this computer and checks it end to end: joining, making a person, linking a second
// device, playing live (two players see each other move), taking over from another device, saving across a
// restart, and dying. Usage: npm run server-check
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const ORIGIN = 'http://localhost:5173';
const state = mkdtempSync(join(tmpdir(), 'nl-server-'));
let failures = 0;
let server = null;

function check(ok, what) {
  console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`);
  if (!ok) failures++;
}

async function start() {
  // Its own process group, so stopping it stops wrangler's helpers too.
  server = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'DEV:1', '--persist-to', state, '--show-interactive-dev-session=false'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    detached: true,
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      const res = await fetch(`${BASE}/`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
  }
  console.log(log);
  throw new Error('server did not start');
}

async function stop() {
  if (!server) return;
  const done = new Promise((r) => server.once('exit', r));
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    // already gone
  }
  await Promise.race([done, new Promise((r) => setTimeout(r, 5000))]);
  await new Promise((r) => setTimeout(r, 800));
  server = null;
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${BASE}/v1/test/${path}`, {
    method,
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null, headers: res.headers };
}

/** A live connection that keeps every message, and can wait for one. */
function connect(token) {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/v1/test/live`);
  const got = [];
  const waiters = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    got.push(msg);
    for (const w of [...waiters]) if (w.test(msg)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(msg);
    }
  };
  const closed = new Promise((r) => (ws.onclose = (e) => r(e.code)));
  const opened = new Promise((r, j) => {
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', token, v: 2 }));
      r();
    };
    ws.onerror = j;
  });
  return {
    ws,
    got,
    closed,
    opened,
    send: (m) => ws.send(JSON.stringify(m)),
    wait(test, ms = 5000) {
      const found = got.find(test);
      if (found) return Promise.resolve(found);
      return new Promise((resolve, reject) => {
        const w = { test, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error('timed out waiting for a message')), ms);
      });
    },
  };
}

const LOOK = { sex: 'female', age: 31, height: 168, weight: 61, hair: 'long', hairColour: 'brown', skin: 'skin-4' };

try {
  await start();
  console.log('server: up');
  const root = await fetch(`${BASE}/`).then((r) => r.json());
  check(root.ok === true, 'answers at /');

  const a = await call('POST', 'join');
  check(a.status === 200 && a.data.token && a.data.player, 'a new player joins');
  check(a.headers.get('access-control-allow-origin') === ORIGIN, "lets the game's page read the answer");
  const tokenA = a.data.token;

  const me0 = await call('GET', 'me', { token: tokenA });
  check(me0.status === 200 && me0.data.person === null, 'a new player has no person yet');
  check((await call('GET', 'me', { token: 'x'.repeat(43) })).status === 401, 'an unknown device is turned away');

  const bad = await call('POST', 'people', { token: tokenA, body: { look: { ...LOOK, age: 9 }, name: 'Ada' } });
  check(bad.status === 400 && bad.data.error === 'bad-look', 'a look outside the rules is turned down');
  const nameless = await call('POST', 'people', { token: tokenA, body: { look: LOOK, name: ' 42 ' } });
  check(nameless.status === 400 && nameless.data.error === 'bad-name', 'a person needs a name');
  const made = await call('POST', 'people', { token: tokenA, body: { look: LOOK, name: '  Ada   Ng<b>7 ' } });
  check(made.status === 200 && made.data.id && made.data.needs.thirst === 100, 'makes a person, needs full');
  check(made.data.name === 'Ada Ngb', 'keeps the name, tidied: letters and single spaces');
  check(typeof made.data.look.eyes === 'string', 'picks eye colour');
  const personA = made.data;
  check((await call('POST', 'people', { token: tokenA, body: { look: LOOK, name: 'Ada' } })).status === 409, 'only one living person per player');

  const link = await call('POST', 'link', { token: tokenA });
  check(link.status === 200 && /^[2-9A-Z]{8}$/.test(link.data.code), 'shows a link code');
  check((await call('POST', 'link/claim', { body: { code: 'ZZZZZZZZ' } })).status === 404, 'a wrong code is turned down');
  const typed = `${link.data.code.slice(0, 4).toLowerCase()} ${link.data.code.slice(4)}`;
  const b = await call('POST', 'link/claim', { body: { code: typed } });
  check(b.status === 200 && b.data.player === a.data.player, 'another device links with the code (any case, with a space)');
  check((await call('POST', 'link/claim', { body: { code: link.data.code } })).status === 404, 'a code works once');
  const meB = await call('GET', 'me', { token: b.data.token });
  check(meB.data.person?.id === personA.id, 'the linked device plays the same person');

  // A second player, to watch the first.
  const c = await call('POST', 'join');
  const personC = (await call('POST', 'people', { token: c.data.token, body: { look: { ...LOOK, sex: 'male', height: 180, weight: 75, hair: 'short' }, name: 'Tom' } })).data;

  const liveA = connect(tokenA);
  await liveA.opened;
  const welcomeA = await liveA.wait((m) => m.t === 'welcome');
  check(welcomeA.person.id === personA.id, 'live: welcome with your person');
  check(welcomeA.people.some((p) => p.id === personC.id && p.online === false), 'live: sees the other person, away');
  check(welcomeA.people.some((p) => p.id === personC.id && p.name === 'Tom'), "live: knows the other person's name");

  const liveC = connect(c.data.token);
  await liveC.opened;
  await liveC.wait((m) => m.t === 'welcome');
  const cameOnline = await liveA.wait((m) => m.t === 'person' && m.person.id === personC.id && m.person.online);
  check(!!cameOnline, 'live: sees the other player come online');

  // Walk A forward a little, as the game would.
  let { x, z } = welcomeA.person;
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 200));
    z -= 0.28;
    liveA.send({ t: 'move', x, z, yaw: 0, g: 1 });
  }
  const moved = await liveC.wait((m) => m.t === 'moves' && m.list.some((e) => e[0] === personA.id && e[4] === 1));
  check(!!moved, 'live: the other player sees you walk');
  const needsAck = await liveA.wait((m) => m.t === 'needs' && m.act === 1);
  check(!!needsAck, 'live: the server counts walking for your needs');
  liveA.send({ t: 'move', x: x + 30, z, yaw: 0, g: 1 });
  const corrected = await liveA.wait((m) => m.t === 'pos');
  check(Math.abs(corrected.z - z) < 0.01, 'live: an impossible jump is put back');
  liveA.send({ t: 'move', x, z, yaw: 0, g: 0 });
  await new Promise((r) => setTimeout(r, 300));

  // The linked device takes over.
  const liveB = connect(b.data.token);
  await liveB.opened;
  await liveB.wait((m) => m.t === 'welcome');
  await liveA.wait((m) => m.t === 'replaced');
  check((await liveA.closed) === 4001, 'live: the first device is told another took over');
  liveB.ws.close();
  const away = await liveC.wait((m) => m.t === 'person' && m.person.id === personA.id && m.person.online === false);
  check(!!away, 'live: the other player sees you go away');
  liveC.ws.close();
  await new Promise((r) => setTimeout(r, 500));

  // Everything is still there after a restart.
  await stop();
  await start();
  const after = await call('GET', 'me', { token: tokenA });
  check(after.data.person?.id === personA.id, 'saved: the person is still there after a restart');
  check(Math.abs(after.data.person.z - z) < 0.01, 'saved: where they stopped');
  check(after.data.person.needs.thirst < 100, 'saved: needs keep dropping');

  // Dying: two days pass (thirst runs out after about 2.5), then two more.
  const skip1 = await call('POST', 'dev/skip', { token: tokenA, body: { hours: 48 } });
  check(skip1.data.person && skip1.data.person.needs.thirst > 0 && skip1.data.person.needs.thirst < 30, 'after two days: thirsty, alive');
  check(skip1.data.person.needs.energy === 0 && skip1.data.person.needs.health < 100, 'after two days awake: no energy, health dropping');
  const liveA2 = connect(tokenA);
  await liveA2.opened;
  await liveA2.wait((m) => m.t === 'welcome');
  const skip2 = await call('POST', 'dev/skip', { token: tokenA, body: { hours: 48 } });
  check(skip2.data.person === null && skip2.data.last?.cause === 'thirst', 'after four days: died of thirst');
  const died = await liveA2.wait((m) => m.t === 'died');
  check(died.person.cause === 'thirst', 'live: told you died');
  check((await liveA2.closed) === 4002, 'live: the connection ends');
  check(skip2.data.last?.name === 'Ada Ngb', 'the person who died keeps their name');
  check((await call('POST', 'people', { token: tokenA, body: { look: { ...LOOK, age: 17 }, name: 'Zoë' } })).data.error === 'bad-look', 'people are 18 or older');
  const again = await call('POST', 'people', { token: tokenA, body: { look: { ...LOOK, age: 18 }, name: 'Zoë' } });
  check(again.status === 200 && again.data.id !== personA.id, 'a new life: a new person, 18 years old');
} catch (err) {
  console.error(err);
  failures++;
} finally {
  await stop();
  rmSync(state, { recursive: true, force: true });
}
console.log(failures ? `${failures} failed` : 'server: all good');
process.exit(failures ? 1 : 0);
