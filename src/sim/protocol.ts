// What the game and the server say to each other (docs/design/online.md). Plain TypeScript, shared by both.
// Requests go to /v1/<world>/..., and the live connection is a WebSocket at /v1/<world>/live.
import type { Needs } from './needs';
import type { Look } from './people';

/** Bumped when messages change in a way an older game can't follow. */
export const PROTOCOL = 2;

/** The test link plays in 'test', the release link in 'release': two separate worlds. */
export const WORLDS = ['test', 'release'] as const;
export type WorldName = (typeof WORLDS)[number];

/** How often the game sends where you are while you move. */
export const MOVE_HZ = 5;
/** The longest message either side will read, in characters. */
export const MAX_MESSAGE = 4096;
/** How long a link code lasts. */
export const LINK_MINUTES = 10;

/** Your own person, as the server sends it. Times are the server's clock, in milliseconds. */
export interface PersonState {
  id: string;
  /** The name they were given when made (people made before names have none). */
  name: string;
  look: Look;
  /** When they were made. */
  born: number;
  x: number;
  z: number;
  /** Which way they face, radians: 0 is north (-Z), turning left is positive. */
  yaw: number;
  /** Their needs at needsAt, while doing act (a gait: 0 idle, 1 walk, 2 run). */
  needs: Needs;
  needsAt: number;
  act: number;
  /** When and of what they died, once they have. */
  died?: number;
  cause?: string;
}

/** Someone else in the world, as you see them. */
export interface OtherPerson {
  id: string;
  name: string;
  look: Look;
  born: number;
  x: number;
  z: number;
  yaw: number;
  /** Gait: 0 idle, 1 walk, 2 run. */
  g: number;
  /** Whether their player is playing right now. Away people stay where they were left. */
  online: boolean;
}

/** GET /v1/<world>/me */
export interface Me {
  player: string;
  /** Your living person, if you have one. */
  person: PersonState | null;
  /** Your last person who died, for the screen that says so. */
  last: PersonState | null;
  now: number;
}

/** POST /v1/<world>/join and /v1/<world>/link/claim: this device's key, kept on the device. */
export interface Joined {
  token: string;
  player: string;
}

/** POST /v1/<world>/link: a short code to type on another device. */
export interface LinkCode {
  code: string;
  expires: number;
}

/** From the game, on the live connection. The first message must be hello. */
export type ClientMessage =
  | { t: 'hello'; token: string; v: number }
  | { t: 'move'; x: number; z: number; yaw: number; g: number };

/** [id, x, z, yaw, gait] */
export type Move = [string, number, number, number, number];

/** From the server, on the live connection. */
export type ServerMessage =
  | { t: 'welcome'; now: number; person: PersonState; people: OtherPerson[] }
  | { t: 'needs'; now: number; needs: Needs; at: number; act: number }
  | { t: 'moves'; now: number; list: Move[] }
  | { t: 'pos'; x: number; z: number }
  | { t: 'person'; person: OtherPerson }
  | { t: 'gone'; id: string }
  | { t: 'died'; now: number; person: PersonState }
  | { t: 'replaced' }
  | { t: 'error'; code: string };

/** Why the server turned a request down (also the error code on the live connection). */
export type ErrorCode =
  | 'unknown-device'
  | 'no-person'
  | 'already-alive'
  | 'bad-look'
  | 'bad-name'
  | 'bad-code'
  | 'too-many'
  | 'old-game'
  | 'bad-request';
