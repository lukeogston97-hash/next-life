// Talking to the game's server (server/, docs/design/online.md): this device's key, your person, linking
// another device, and the live connection while you play. The server decides everything; this only asks
// and listens.
import server from '../../content/server.json';
import type { Look } from '../sim/people';
import {
  MOVE_HZ,
  PROTOCOL,
  type ClientMessage,
  type ErrorCode,
  type Joined,
  type LinkCode,
  type Me,
  type PersonState,
  type ServerMessage,
  type WorldName,
} from '../sim/protocol';

/** The test link plays in the test world, the release link in the real one. */
export const WORLD: WorldName = __NL_CHANNEL__ === 'release' ? 'release' : 'test';

function serverUrl(): string {
  const asked = new URLSearchParams(location.search).get('server');
  if (asked) return asked.replace(/\/$/, '');
  // On this computer, the server from npm run server.
  if (import.meta.env.DEV) return `http://${location.hostname}:8787`;
  return server.url;
}

const KEY = `nl.${WORLD}.device`;

/** A request the server turned down, with its reason (or 'offline' when it couldn't be reached). */
export class ServerError extends Error {
  constructor(
    readonly code: ErrorCode | 'offline',
    readonly status = 0,
  ) {
    super(code);
  }
}

export class GameClient {
  readonly base = serverUrl();
  /** Server time minus this device's time, in milliseconds. */
  offset = 0;

  get token(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }

  private set token(value: string | null) {
    try {
      if (value) localStorage.setItem(KEY, value);
      else localStorage.removeItem(KEY);
    } catch {
      // Storage blocked (private browsing): this device can't keep a person between visits.
    }
  }

  /** The server's clock now. */
  now(): number {
    return Date.now() + this.offset;
  }

  private async call<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.base}/v1/${WORLD}/${path}`, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(auth && this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ServerError('offline');
    }
    const data = (await res.json().catch(() => null)) as (T & { error?: ErrorCode; now?: number }) | null;
    if (!res.ok || !data) throw new ServerError(data?.error ?? 'bad-request', res.status);
    if (typeof data.now === 'number') this.offset = data.now - Date.now();
    return data;
  }

  /** You and your person. Makes this device a new player the first time. */
  async me(): Promise<Me> {
    if (!this.token) {
      const joined = await this.call<Joined>('POST', 'join', undefined, false);
      this.token = joined.token;
    }
    try {
      return await this.call<Me>('GET', 'me');
    } catch (err) {
      // A key the world doesn't know (it was reset, say): start again as a new player.
      if (err instanceof ServerError && err.code === 'unknown-device') {
        this.token = null;
        return this.me();
      }
      throw err;
    }
  }

  makePerson(look: Look, name: string): Promise<PersonState> {
    return this.call<PersonState>('POST', 'people', { look, name });
  }

  /** A short code to type on another device, to play the same person there. */
  linkCode(): Promise<LinkCode> {
    return this.call<LinkCode>('POST', 'link');
  }

  /** Makes this device play the person from the device that showed the code. */
  async useCode(code: string): Promise<void> {
    const joined = await this.call<Joined>('POST', 'link/claim', { code }, false);
    this.token = joined.token;
  }

  /** Opens the live connection for playing. */
  live(handlers: LiveHandlers): Live {
    return new Live(this, handlers);
  }
}

export interface LiveHandlers {
  message(msg: ServerMessage): void;
  /** Connected (true) or lost and trying again (false). */
  connection(up: boolean): void;
}

/** The live connection: says where you are while you move, and hears everything else. Reconnects itself. */
export class Live {
  private ws: WebSocket | null = null;
  private closed = false;
  private retry = 0;
  private ping = 0;
  private lastSent = 0;
  private pending: Extract<ClientMessage, { t: 'move' }> | null = null;
  private lastGait = -1;
  private flushTimer = 0;

  constructor(
    private client: GameClient,
    private handlers: LiveHandlers,
  ) {
    this.open();
  }

  private open(): void {
    if (this.closed) return;
    const url = `${this.client.base.replace(/^http/, 'ws')}/v1/${WORLD}/live`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', token: this.client.token ?? '', v: PROTOCOL } satisfies ClientMessage));
      this.ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"t":"ping"}'), 25_000);
    };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string' || e.data === '{"t":"pong"}') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data) as ServerMessage;
      } catch {
        return;
      }
      if ('now' in msg && typeof msg.now === 'number') this.client.offset = msg.now - Date.now();
      if (msg.t === 'welcome') {
        this.retry = 0;
        this.lastGait = -1;
        this.handlers.connection(true);
      }
      this.handlers.message(msg);
    };
    ws.onclose = (e) => {
      window.clearInterval(this.ping);
      if (this.closed) return;
      // Taken over by another device, died, or turned away: don't keep trying.
      if (e.code === 4001 || e.code === 4002 || e.code === 4003) {
        this.closed = true;
        return;
      }
      this.handlers.connection(false);
      const wait = Math.min(15_000, 500 * 2 ** this.retry++);
      window.setTimeout(() => this.open(), wait);
    };
  }

  /** Where you are now. Sent a few times a second while you move, and at once when you stop or start. */
  move(x: number, z: number, yaw: number, gait: number): void {
    const msg = { t: 'move' as const, x: round(x), z: round(z), yaw: round(yaw), g: gait };
    const now = performance.now();
    const changed = gait !== this.lastGait;
    if (!changed && gait === 0) return; // standing still: nothing new to say
    this.pending = msg;
    if (changed || now - this.lastSent >= 1000 / MOVE_HZ) this.flush();
    else if (!this.flushTimer) this.flushTimer = window.setTimeout(() => this.flush(), 1000 / MOVE_HZ - (now - this.lastSent));
  }

  private flush(): void {
    window.clearTimeout(this.flushTimer);
    this.flushTimer = 0;
    const msg = this.pending;
    if (!msg || this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
    this.lastSent = performance.now();
    this.lastGait = msg.g;
    this.pending = null;
  }

  close(): void {
    this.closed = true;
    window.clearInterval(this.ping);
    window.clearTimeout(this.flushTimer);
    this.ws?.close(1000, 'bye');
  }
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
