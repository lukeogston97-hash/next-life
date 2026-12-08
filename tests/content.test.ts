import { describe, expect, it } from 'vitest';
import version from '../content/version.json';
import whatsNew from '../content/whats-new.json';

// The rules for What's new and the version number (docs/working.md).

const VERSION = /^\d+\.\d+\.\d+$/;
const LISTS = ['added', 'improved', 'fixed'] as const;

type Entry = { version: string; date: string; from?: string } & Partial<Record<(typeof LISTS)[number], string[]>>;

const entries = whatsNew.entries as Entry[];

function compare(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

describe('version', () => {
  it('is Major.Minor.Patch with a whole build number of 1 or more', () => {
    expect(version.version).toMatch(VERSION);
    expect(Number.isInteger(version.build)).toBe(true);
    expect(version.build).toBeGreaterThanOrEqual(1);
  });

  it("has What's new for the current version, once it has anything", () => {
    // Empty is fine: Next Life started fresh on 8 Dec 2026 (Luke: empty until there's something to play).
    if (entries.length) expect(entries[0].version).toBe(version.version);
  });
});

describe("What's new", () => {
  it('lists versions newest first, each once', () => {
    for (let i = 1; i < entries.length; i++) {
      expect(compare(entries[i - 1].version, entries[i].version)).toBeGreaterThan(0);
    }
  });

  it('gives every entry a version, a date and at least one line', () => {
    for (const e of entries) {
      expect(e.version).toMatch(VERSION);
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const lines = LISTS.flatMap((k) => e[k] ?? []);
      expect(lines.length, `v${e.version} has no lines`).toBeGreaterThan(0);
    }
  });

  it('keeps lines short and plain for players', () => {
    for (const e of entries) {
      for (const k of LISTS) {
        for (const line of e[k] ?? []) {
          const where = `v${e.version} ${k}: "${line}"`;
          expect(line.length, `${where} is over 90 letters`).toBeLessThanOrEqual(90);
          expect(line.trim(), `${where} has spaces at an end`).toBe(line);
          expect(line.endsWith('.'), `${where} ends with a full stop`).toBe(false);
          expect(line.includes('—'), `${where} has an em-dash`).toBe(false);
          expect(/^(Added|Improved|Fixed)\b/i.test(line), `${where} starts with the list's name`).toBe(false);
        }
      }
    }
  });
});
