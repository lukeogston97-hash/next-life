// Device keys, link codes and ids. Device keys are only ever saved hashed, so the saved data can't be
// used to play as anyone.
import { createHash } from 'node:crypto';

const CODE_LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O or 1/I, so codes are easy to read and type
const CODE_LENGTH = 8;
const ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function bytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** A random number from 0 to 1, from the secure random source. */
export function random(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

/** A device's key: 32 random bytes, as URL-safe base64. */
export function newToken(): string {
  return btoa(String.fromCharCode(...bytes(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Ids like p_k3x9... (players) and h_... (people). */
export function newId(prefix: string): string {
  return `${prefix}_${Array.from(bytes(12), (b) => ID_LETTERS[b % ID_LETTERS.length]).join('')}`;
}

/** A code to link another device, like 7KQ4 MZ2C (shown with a space, typed with or without). */
export function linkCode(): string {
  // 256 is a multiple of 32, so every letter is equally likely.
  return Array.from(bytes(CODE_LENGTH), (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

/** A typed code, tidied: capitals, without spaces or dashes. */
export function normaliseCode(typed: string): string {
  return typed.toUpperCase().replace(/[\s-]/g, '').slice(0, 16);
}
