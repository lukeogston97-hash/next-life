// One world: everyone in it, saved in its own small database, with a live connection to each player
// who is playing. The server decides everything; games only ask (docs/design/online.md).
import { DurableObject } from 'cloudflare:workers';
import { GAITS, advanceNeeds, canRun, completeNeeds, freshNeeds, secondsUntilDeath, type Needs } from '../src/sim/needs';
import { checkLook, checkName, randomEyes, type Look } from '../src/sim/people';
import { pondBarrier, WORLD_HALF } from '../src/sim/land';
import { pickSpawn } from '../src/sim/spawn';
import { WALK } from '../src/sim/walk';
import {
  LINK_MINUTES,
  MAX_MESSAGE,
  PROTOCOL,
  type ClientMessage,
  type ErrorCode,
  type Me,
  type Move,
  type OtherPerson,
  type PersonState,
  type ServerMessage,
} from '../src/sim/protocol';
import { migrate, type PersonRow } from './db';
import server from '../content/server.json';
import { hashToken, linkCode, newId, newToken, normaliseCode, random } from './keys';

/** Which person a live connection plays, once it has said hello. */
interface Attachment {
  player: string;
  person: string;
}

/** Where an online person is, kept in memory between saves. */
interface Live {
  x: number;
  z: number;
  yaw: number;
  g: number;
  /** When the last move arrived, and when the position was last saved. */
  at: number;
  savedAt: number;
}

/** Save a moving person's position at most this often (and always when they stop). */
const SAVE_EVERY_MS = 5000;
/** Only note that a device was used once an hour, to keep writes down. */
const SEEN_EVERY_MS = 3600_000;

/** Settings from wrangler. DEV is only set when running on this computer (npm run server). */
export interface WorldEnv {
  DEV?: string;
}

export class World extends DurableObject<WorldEnv> {
  private sql: SqlStorage;
  private live = new Map<string, Live>();
  private limits = new Map<string, { count: number; until: number }>();
  private resetChecked = false;

  constructor(ctx: DurableObjectState, env: WorldEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      migrate(this.sql);
    });
    // Keep-alive pings are answered without waking the world.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ---------- Requests ----------

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/v1\/[a-z]+\//, '');
    this.resetIfAsked(url.pathname.match(/^\/v1\/([a-z]+)\//)?.[1] ?? '');
    try {
      if (path === 'live') return this.openLive(request);
      if (request.method === 'POST' && path === 'join') return this.join(request);
      if (request.method === 'POST' && path === 'link/claim') return this.claimLink(request);
      const player = this.deviceOwner(request);
      if (!player) return fail('unknown-device', 401);
      if (request.method === 'GET' && path === 'me') return json(this.me(player));
      if (request.method === 'POST' && path === 'people') return this.makePerson(player, await readJson(request));
      if (request.method === 'POST' && path === 'link') return json(this.makeLink(player));
      if (request.method === 'POST' && path === 'dev/skip' && this.env.DEV === '1') return this.skip(player, await readJson(request));
      if (request.method === 'POST' && path === 'dev/place' && this.env.DEV === '1') return this.place(player, await readJson(request));
      return fail('bad-request', 404);
    } catch (err) {
      console.error('request failed', path, err);
      return fail('bad-request', 400);
    }
  }

  /** A new player, with this device's key. */
  private join(request: Request): Response {
    if (!this.allow(`join:${clientIp(request)}`, 30)) return fail('too-many', 429);
    const now = Date.now();
    const player = newId('p');
    const token = newToken();
    this.sql.exec('INSERT INTO players (id, created) VALUES (?, ?)', player, now);
    this.sql.exec('INSERT INTO devices (hash, player, created, seen) VALUES (?, ?, ?, ?)', hashToken(token), player, now, now);
    return json({ token, player });
  }

  private me(player: string): Me {
    const now = Date.now();
    this.settleDeaths(now);
    const alive = this.sql.exec<PersonRow>('SELECT * FROM people WHERE player = ? AND died IS NULL', player).toArray()[0];
    const dead = this.sql
      .exec<PersonRow>('SELECT * FROM people WHERE player = ? AND died IS NOT NULL ORDER BY died DESC LIMIT 1', player)
      .toArray()[0];
    return { player, person: alive ? this.stateOf(alive, now) : null, last: dead ? this.stateOf(dead, now) : null, now };
  }

  private makePerson(player: string, body: unknown): Response {
    const now = Date.now();
    this.settleDeaths(now);
    const existing = this.sql.exec('SELECT id FROM people WHERE player = ? AND died IS NULL', player).toArray()[0];
    if (existing) return fail('already-alive', 409);
    const asked = body as { look?: Record<string, unknown>; name?: unknown } | null;
    // Eye colour isn't chosen: the game picks one at random to show while making the person, and the
    // server picks one if it didn't.
    const look = checkLook(asked?.look ? { eyes: randomEyes(random), ...asked.look } : null);
    if (typeof look === 'string') return fail('bad-look', 400, look);
    const name = checkName(asked?.name);
    if (name === null) return fail('bad-name', 400);
    const spot = pickSpawn(random);
    const id = newId('h');
    const needs = freshNeeds();
    const death = secondsUntilDeath(needs, 'idle');
    this.sql.exec(
      `INSERT INTO people (id, player, name, born, look, x, z, yaw, needs, needs_at, act, dies_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      id, player, name, now, JSON.stringify(look), round(spot.x), round(spot.z), round(spot.yaw), JSON.stringify(needs), now,
      Number.isFinite(death.seconds) ? Math.round(now + death.seconds * 1000) : null,
    );
    this.scheduleAlarm();
    const row = this.row(id)!;
    this.broadcast({ t: 'person', person: this.otherOf(row) }, null);
    return json(this.stateOf(row, now));
  }

  /**
   * Empties the world when its number in content/server.json (resets) is higher than the last reset done
   * here: every player, device, person and link code goes, and everyone starts again.
   */
  private resetIfAsked(world: string): void {
    if (this.resetChecked) return;
    this.resetChecked = true;
    const want = (server.resets as Record<string, unknown>)[world];
    if (typeof want !== 'number') return;
    const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'reset'").toArray()[0];
    if (want <= (row ? Number(row.value) : 0)) return;
    // Anyone still connected is told their device is unknown, so their game starts again too.
    for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'unknown-device');
    this.sql.exec('DELETE FROM people; DELETE FROM devices; DELETE FROM players; DELETE FROM links;');
    this.sql.exec("INSERT INTO meta (key, value) VALUES ('reset', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(want));
    this.live.clear();
    void this.ctx.storage.deleteAlarm();
    console.log(`world ${world}: reset ${want}`);
  }

  /** For testing on this computer only: moves a person's clock back, as if hours had passed. */
  private skip(player: string, body: unknown): Response {
    const hours = Number((body as { hours?: unknown } | null)?.hours);
    if (!Number.isFinite(hours) || hours <= 0) return fail('bad-request', 400);
    const ms = Math.round(hours * 3600_000);
    this.sql.exec('UPDATE people SET needs_at = needs_at - ?, born = born - ?, dies_at = dies_at - ? WHERE player = ? AND died IS NULL', ms, ms, ms, player);
    const now = Date.now();
    this.settleDeaths(now);
    this.scheduleAlarm();
    return json(this.me(player));
  }

  /** For testing on this computer only: moves a person somewhere, as if they had walked there. */
  private place(player: string, body: unknown): Response {
    const at = body as { x?: unknown; z?: unknown } | null;
    const x = Number(at?.x);
    const z = Number(at?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return fail('bad-request', 400);
    const row = this.sql.exec<PersonRow>('SELECT * FROM people WHERE player = ? AND died IS NULL', player).toArray()[0];
    if (!row) return fail('no-person', 404);
    this.sql.exec('UPDATE people SET x = ?, z = ? WHERE id = ?', round(x), round(z), row.id);
    const live = this.live.get(row.id);
    if (live) Object.assign(live, { x: round(x), z: round(z) });
    this.broadcast({ t: 'person', person: this.otherOf(this.row(row.id)!) }, null);
    return json(this.me(player));
  }

  private makeLink(player: string) {
    const now = Date.now();
    this.sql.exec('DELETE FROM links WHERE player = ? OR expires < ?', player, now);
    let code = linkCode();
    while (this.sql.exec('SELECT code FROM links WHERE code = ?', code).toArray().length) code = linkCode();
    const expires = now + LINK_MINUTES * 60_000;
    this.sql.exec('INSERT INTO links (code, player, expires) VALUES (?, ?, ?)', code, player, expires);
    return { code, expires };
  }

  /** Links this device to the player who showed the code: a new key for this device. */
  private async claimLink(request: Request): Promise<Response> {
    const ip = clientIp(request);
    if (!this.allow(`claim-check:${ip}`, 20, false)) return fail('too-many', 429);
    const body = (await readJson(request)) as { code?: unknown } | null;
    const code = normaliseCode(typeof body?.code === 'string' ? body.code : '');
    const now = Date.now();
    const link = this.sql.exec<{ player: string; expires: number }>('SELECT player, expires FROM links WHERE code = ?', code).toArray()[0];
    if (!link || link.expires < now) {
      this.allow(`claim-check:${ip}`, 20); // count the miss
      return fail('bad-code', 404);
    }
    this.sql.exec('DELETE FROM links WHERE code = ?', code);
    const token = newToken();
    this.sql.exec('INSERT INTO devices (hash, player, created, seen) VALUES (?, ?, ?, ?)', hashToken(token), link.player, now, now);
    return json({ token, player: link.player });
  }

  /** Who a request's device key belongs to. */
  private deviceOwner(request: Request): string | null {
    const auth = request.headers.get('Authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    return token ? this.playerForToken(token) : null;
  }

  private playerForToken(token: string): string | null {
    if (token.length < 20 || token.length > 100) return null;
    const hash = hashToken(token);
    const row = this.sql.exec<{ player: string; seen: number }>('SELECT player, seen FROM devices WHERE hash = ?', hash).toArray()[0];
    if (!row) return null;
    const now = Date.now();
    if (now - row.seen > SEEN_EVERY_MS) this.sql.exec('UPDATE devices SET seen = ? WHERE hash = ?', now, hash);
    return row.player;
  }

  // ---------- Live connections ----------

  private openLive(request: Request): Response {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return fail('bad-request', 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    try {
      if (typeof data !== 'string' || data.length > MAX_MESSAGE) return ws.close(1009, 'too big');
      const msg = JSON.parse(data) as ClientMessage;
      const who = ws.deserializeAttachment() as Attachment | null;
      if (!who) {
        if (msg.t !== 'hello') return ws.close(4000, 'hello first');
        return this.hello(ws, msg);
      }
      if (msg.t === 'move') return this.move(ws, who, msg);
    } catch (err) {
      console.error('message failed', err);
    }
  }

  private hello(ws: WebSocket, msg: Extract<ClientMessage, { t: 'hello' }>): void {
    if (msg.v !== PROTOCOL) return this.refuse(ws, 'old-game');
    const player = typeof msg.token === 'string' ? this.playerForToken(msg.token) : null;
    if (!player) return this.refuse(ws, 'unknown-device');
    const now = Date.now();
    this.settleDeaths(now);
    const row = this.sql.exec<PersonRow>('SELECT * FROM people WHERE player = ? AND died IS NULL', player).toArray()[0];
    if (!row) return this.refuse(ws, 'no-person');
    // One device plays a person at a time: the newest takes over.
    const before = this.socketFor(row.id);
    ws.serializeAttachment({ player, person: row.id } satisfies Attachment);
    if (before) {
      send(before, { t: 'replaced' });
      before.close(4001, 'replaced');
    }
    // Arriving, they're standing still, whatever they were doing when they were last seen.
    if (row.act !== 0) this.changeAct(row, 0, now, null);
    const fresh = this.row(row.id);
    if (!fresh || fresh.died) return this.refuse(ws, 'no-person');
    this.live.set(row.id, { x: fresh.x, z: fresh.z, yaw: fresh.yaw, g: 0, at: now, savedAt: now });
    const people: OtherPerson[] = this.sql
      .exec<PersonRow>('SELECT * FROM people WHERE died IS NULL AND id != ?', row.id)
      .toArray()
      .map((r) => this.otherOf(r));
    send(ws, { t: 'welcome', now, person: this.stateOf(fresh, now), people });
    if (!before) this.broadcast({ t: 'person', person: this.otherOf(fresh) }, ws);
  }

  private move(ws: WebSocket, who: Attachment, msg: Extract<ClientMessage, { t: 'move' }>): void {
    const now = Date.now();
    const live = this.liveFor(who.person, now);
    if (!live) return;
    if (![msg.x, msg.z, msg.yaw, msg.g].every(Number.isFinite)) return;
    let g = Math.max(0, Math.min(2, Math.round(msg.g)));
    // Nothing faster than a run, give or take the network.
    const dt = Math.min(2, Math.max(0.05, (now - live.at) / 1000));
    const lim = WORLD_HALF - WALK.edgeMargin;
    let x = Math.max(-lim, Math.min(lim, msg.x));
    let z = Math.max(-lim, Math.min(lim, msg.z));
    if (Math.hypot(x - live.x, z - live.z) > WALK.runSpeed * 1.35 * dt + 0.75) {
      send(ws, { t: 'pos', x: live.x, z: live.z });
      return;
    }
    const pushed = pondBarrier.push(x, z);
    if (pushed) {
      x = pushed.x;
      z = pushed.z;
    }
    const yaw = Math.atan2(Math.sin(msg.yaw), Math.cos(msg.yaw));
    if (g !== live.g) {
      const row = this.row(who.person);
      if (!row || row.died) return;
      if (g === 2 && !canRun(this.needsNow(row, now).needs)) g = 1;
      if (g !== live.g) this.changeAct(row, g, now, ws);
    }
    Object.assign(live, { x, z, yaw, g, at: now });
    if (g === 0 || now - live.savedAt > SAVE_EVERY_MS) this.savePosition(who.person, live, now);
    const move: Move = [who.person, round(x), round(z), round(yaw), g];
    this.broadcast({ t: 'moves', now, list: [move] }, ws);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.leave(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.leave(ws);
  }

  /** A player stopped playing: their person stays where they are, standing, awake. */
  private leave(ws: WebSocket): void {
    const who = ws.deserializeAttachment() as Attachment | null;
    if (!who || this.socketFor(who.person, ws)) return;
    const now = Date.now();
    const live = this.liveFor(who.person, now);
    const row = this.row(who.person);
    if (live) this.savePosition(who.person, live, now);
    this.live.delete(who.person);
    if (!row || row.died) return;
    if (row.act !== 0) this.changeAct(row, 0, now, null);
    this.broadcast({ t: 'person', person: { ...this.otherOf(this.row(who.person)!), online: false, g: 0 } }, ws);
  }

  private refuse(ws: WebSocket, code: ErrorCode): void {
    send(ws, { t: 'error', code });
    ws.close(4003, code);
  }

  // ---------- Needs and dying ----------

  /** Needs now, from the saved needs and what the person has been doing since. */
  private needsNow(row: PersonRow, now: number) {
    const saved = completeNeeds(JSON.parse(row.needs) as Partial<Needs>);
    return advanceNeeds(saved, GAITS[row.act] ?? 'idle', (now - row.needs_at) / 1000);
  }

  /** Brings needs up to now under the old activity, then starts counting the new one. */
  private changeAct(row: PersonRow, act: number, now: number, ws: WebSocket | null): void {
    const out = this.needsNow(row, now);
    if (out.diedAfter !== undefined) {
      this.settleDeaths(now);
      return;
    }
    const death = secondsUntilDeath(out.needs, GAITS[act]);
    const diesAt = Number.isFinite(death.seconds) ? Math.round(now + death.seconds * 1000) : null;
    this.sql.exec(
      'UPDATE people SET needs = ?, needs_at = ?, act = ?, dies_at = ? WHERE id = ?',
      JSON.stringify(roundNeeds(out.needs)), now, act, diesAt, row.id,
    );
    if (ws) send(ws, { t: 'needs', now, needs: roundNeeds(out.needs), at: now, act });
    this.scheduleAlarm();
  }

  /** Marks everyone whose time has come as dead, and tells the world. */
  private settleDeaths(now: number): void {
    const due = this.sql.exec<PersonRow>('SELECT * FROM people WHERE died IS NULL AND dies_at IS NOT NULL AND dies_at <= ?', now).toArray();
    for (const row of due) {
      const out = this.needsNow(row, now);
      const died = row.dies_at ?? now;
      this.sql.exec(
        'UPDATE people SET needs = ?, needs_at = ?, act = 0, died = ?, cause = ? WHERE id = ?',
        JSON.stringify(roundNeeds(out.needs)), died, died, out.cause ?? 'health', row.id,
      );
      this.live.delete(row.id);
      this.broadcast({ t: 'gone', id: row.id }, null);
      const ws = this.socketFor(row.id);
      if (ws) {
        send(ws, { t: 'died', now, person: this.stateOf(this.row(row.id)!, now) });
        ws.close(4002, 'died');
      }
    }
    if (due.length) this.scheduleAlarm();
  }

  /** Wakes the world when the next person's time comes, even if nobody is playing. */
  private scheduleAlarm(): void {
    const next = this.sql.exec<{ t: number | null }>('SELECT MIN(dies_at) AS t FROM people WHERE died IS NULL').toArray()[0]?.t;
    if (next == null) void this.ctx.storage.deleteAlarm();
    else void this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
  }

  async alarm(): Promise<void> {
    this.settleDeaths(Date.now());
    this.scheduleAlarm();
  }

  // ---------- Helpers ----------

  private row(id: string): PersonRow | null {
    return this.sql.exec<PersonRow>('SELECT * FROM people WHERE id = ?', id).toArray()[0] ?? null;
  }

  private stateOf(row: PersonRow, now: number): PersonState {
    const live = this.live.get(row.id);
    if (row.died) {
      return {
        id: row.id, name: row.name, look: JSON.parse(row.look) as Look, born: row.born, x: row.x, z: row.z, yaw: row.yaw,
        needs: completeNeeds(JSON.parse(row.needs) as Partial<Needs>), needsAt: row.needs_at, act: 0,
        died: row.died, cause: row.cause ?? undefined,
      };
    }
    const out = this.needsNow(row, now);
    return {
      id: row.id, name: row.name, look: JSON.parse(row.look) as Look, born: row.born,
      x: live?.x ?? row.x, z: live?.z ?? row.z, yaw: live?.yaw ?? row.yaw,
      needs: roundNeeds(out.needs), needsAt: now, act: row.act,
    };
  }

  private otherOf(row: PersonRow): OtherPerson {
    const live = this.live.get(row.id);
    const online = !!this.socketFor(row.id);
    return {
      id: row.id, name: row.name, look: JSON.parse(row.look) as Look, born: row.born,
      x: live?.x ?? row.x, z: live?.z ?? row.z, yaw: live?.yaw ?? row.yaw, g: online ? (live?.g ?? 0) : 0, online,
    };
  }

  /** The live position of an online person (rebuilt from the saved one after the world has slept). */
  private liveFor(person: string, now: number): Live | null {
    let live = this.live.get(person);
    if (!live) {
      const row = this.row(person);
      if (!row || row.died) return null;
      live = { x: row.x, z: row.z, yaw: row.yaw, g: row.act, at: now, savedAt: now };
      this.live.set(person, live);
    }
    return live;
  }

  private savePosition(person: string, live: Live, now: number): void {
    this.sql.exec('UPDATE people SET x = ?, z = ?, yaw = ? WHERE id = ? AND died IS NULL', round(live.x), round(live.z), round(live.yaw), person);
    live.savedAt = now;
  }

  private socketFor(person: string, except?: WebSocket): WebSocket | null {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const who = ws.deserializeAttachment() as Attachment | null;
      if (who?.person === person && ws.readyState === WebSocket.OPEN) return ws;
    }
    return null;
  }

  private broadcast(msg: ServerMessage, except: WebSocket | null): void {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || !ws.deserializeAttachment()) continue;
      try {
        ws.send(text);
      } catch {
        // A connection closing as we send; it says goodbye on its own.
      }
    }
  }

  /** A simple limit on how often one address can do something (count: per hour). */
  private allow(key: string, count: number, use = true): boolean {
    const now = Date.now();
    let entry = this.limits.get(key);
    if (!entry || entry.until < now) {
      entry = { count: 0, until: now + 3600_000 };
      this.limits.set(key, entry);
    }
    if (entry.count >= count) return false;
    if (use) entry.count++;
    return true;
  }
}

function send(ws: WebSocket, msg: ServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Closed already.
  }
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function roundNeeds(needs: Needs): Needs {
  const out: Needs = {};
  for (const [k, v] of Object.entries(needs)) out[k] = Math.round(v * 10000) / 10000;
  return out;
}

function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'local';
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_MESSAGE) throw new Error('too big');
  return text ? JSON.parse(text) : null;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function fail(code: ErrorCode, status: number, detail?: string): Response {
  return json({ error: code, ...(detail ? { detail } : {}) }, status);
}
