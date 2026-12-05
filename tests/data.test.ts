// Checks that the data files fit together, so a change to one of them can't quietly break the game.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import needs from '../content/needs.json';
import people from '../content/people.json';
import world from '../content/world.json';
import words from '../content/words.json';
import { duration } from '../src/ui/words';

const ASSETS = new URL('../public/assets/', import.meta.url);
const asset = (path: string) => existsSync(new URL(path, ASSETS));

describe('people.json', () => {
  it('names hair styles that have a model and a name on screen', () => {
    const styles = words.create.styles as Record<string, string>;
    for (const h of people.hair) {
      expect(asset(`people/hair-${h.model}.png`), `hair model ${h.model} (tools/people/build.py makes it)`).toBe(true);
      expect(styles[h.id], `content/words.json create.styles.${h.id}`).toBeTruthy();
    }
  });

  it('has skin tones with a texture for every age and sex', () => {
    for (const s of people.skins) {
      for (const age of ['young', 'middleage', 'old']) {
        for (const sex of people.sexes) expect(asset(`people/skin-${s.base}-${age}-${sex}.jpg`), `${s.base} ${age} ${sex}`).toBe(true);
      }
    }
  });

  it('has eye colours with textures', () => {
    for (const e of people.eyes) expect(asset(`people/eyes-${e.id}.png`), e.id).toBe(true);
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
  it('only grows kinds of tree that exist, with textures', () => {
    const kinds = world.trees.kinds as Record<string, { preset: string; leaf: string; bark: string }>;
    for (const zone of Object.values(world.trees.zones)) {
      for (const k of Object.keys(zone)) if (k !== '_help') expect(kinds[k], `tree kind ${k}`).toBeTruthy();
    }
    for (const k of Object.keys(world.trees.bushes)) expect(kinds[k], `bush kind ${k}`).toBeTruthy();
    for (const [id, k] of Object.entries(kinds)) {
      expect(asset(`leaves/${k.leaf}.webp`), `${id} leaves`).toBe(true);
      expect(asset(`bark/${k.bark}_color.jpg`), `${id} bark`).toBe(true);
    }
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
