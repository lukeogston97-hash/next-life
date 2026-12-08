// Checks that the data files fit together, so a change to one of them can't quietly break the game.
import { describe, expect, it } from 'vitest';
import needs from '../content/needs.json';
import people from '../content/people.json';
import world from '../content/world.json';
import words from '../content/words.json';
import { duration } from '../src/ui/words';

describe('people.json', () => {
  const hex = /^#[0-9a-f]{6}$/i;

  it('names every hair style on screen', () => {
    const styles = words.create.styles as Record<string, string>;
    for (const h of people.hair) expect(styles[h.id], `content/words.json create.styles.${h.id}`).toBeTruthy();
  });

  it('has colours for skins, hair, eyes and clothes', () => {
    for (const c of [...people.skins, ...people.hairColours, ...people.eyes]) expect(c.colour, c.id).toMatch(hex);
    const { shirts, bottoms, shoes, shortsShare } = people.clothes;
    for (const c of [...shirts, ...bottoms, ...shoes]) expect(c).toMatch(hex);
    expect(shortsShare).toBeGreaterThanOrEqual(0);
    expect(shortsShare).toBeLessThanOrEqual(1);
  });

  it('has defaults that are among the choices', () => {
    for (const sex of people.sexes as ('male' | 'female')[]) {
      const d = people.defaults[sex];
      expect(people.hair.some((h) => h.id === d.hair)).toBe(true);
      expect(people.hairColours.some((c) => c.id === d.hairColour)).toBe(true);
      expect(people.skins.some((c) => c.id === d.skin)).toBe(true);
    }
  });
});

describe('needs.json', () => {
  it('names every need on screen, and every need has a start', () => {
    const shown = words.play.needs as Record<string, string>;
    for (const id of needs.order) {
      expect((needs.needs as Record<string, { start: number }>)[id]?.start, id).toBe(100);
      expect(shown[id], `content/words.json play.needs.${id}`).toBeTruthy();
    }
  });
});

describe('world.json', () => {
  it('only grows kinds of tree that exist, each with a shape and colours', () => {
    const kinds = world.trees.kinds as Record<string, { shape: string; width: number; leaves: string[]; trunk?: string; marks?: string; flowers?: string }>;
    for (const zone of Object.values(world.trees.zones)) {
      for (const k of Object.keys(zone)) if (k !== '_help') expect(kinds[k], `tree kind ${k}`).toBeTruthy();
    }
    for (const k of Object.keys(world.trees.bushes)) expect(kinds[k], `bush kind ${k}`).toBeTruthy();
    for (const k of Object.keys(world.trees.undergrowth.kinds)) expect(kinds[k], `undergrowth kind ${k}`).toBeTruthy();
    const hex = /^#[0-9a-f]{6}$/i;
    for (const [id, k] of Object.entries(kinds)) {
      expect(['cone', 'round', 'bush'], `${id} shape`).toContain(k.shape);
      expect(k.width, `${id} width`).toBeGreaterThan(0);
      expect(k.leaves.length, `${id} leaves`).toBe(2);
      for (const c of [...k.leaves, k.trunk, k.marks, k.flowers]) if (c !== undefined) expect(c, `${id} colour`).toMatch(hex);
    }
  });

  it('has the look\'s colours as proper colours', () => {
    const hex = /^#[0-9a-f]{6}$/i;
    const walk = (v: unknown, at: string): void => {
      if (typeof v === 'string') {
        if (!at.endsWith('_help')) expect(v, at).toMatch(hex);
      } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
    };
    walk(world.look, 'look');
  });
});

describe('words', () => {
  it('says how long someone lived in plain words', () => {
    const h = 3600_000;
    expect(duration(66 * h + 20 * 60_000)).toBe('2 days, 18 hours');
    expect(duration(24 * h)).toBe('1 day');
    expect(duration(5 * h + 60_000)).toBe('5 hours, 1 minute');
    expect(duration(30_000)).toBe('1 minute');
  });

  it('has no em-dashes', () => {
    expect(JSON.stringify(words).includes('—')).toBe(false);
  });
});
