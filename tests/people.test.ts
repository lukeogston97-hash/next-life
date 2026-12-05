import { describe, expect, it } from 'vitest';
import { AGE, EYES, HAIR, HAIR_COLOURS, NAME, SKINS, ageNow, checkLook, checkName, defaultLook, heightRange, randomEyes, settleLook, tidyName, weightRange } from '../src/sim/people';
import { POND, WATER_LEVEL, heightAt, pondBarrier, pondReach, waterDepthAt } from '../src/sim/land';
import { pickSpawn, worldSolids } from '../src/sim/spawn';
import { mulberry32 } from '../src/sim/noise';

describe('people', () => {
  it('start with a look inside the rules', () => {
    for (const sex of ['male', 'female'] as const) expect(checkLook(defaultLook(sex))).toEqual(defaultLook(sex));
  });

  it('are 18 to 80, with heights and weights that suit their age and height', () => {
    expect([AGE.min, AGE.max]).toEqual([18, 80]);
    const [lo13, hi13] = heightRange('male', 13);
    const [lo30, hi30] = heightRange('male', 30);
    expect(hi13).toBeLessThan(hi30);
    expect(lo13).toBeLessThanOrEqual(lo30);
    const [wlo, whi] = weightRange(180);
    expect(wlo).toBeGreaterThan(45);
    expect(whi).toBeLessThan(130);
    const ok = defaultLook('female');
    expect(checkLook({ ...ok, age: 17 })).toBe('age');
    expect(checkLook({ ...ok, age: 81 })).toBe('age');
    expect(checkLook({ ...ok, height: 230 })).toBe('height');
    expect(checkLook({ ...ok, weight: 300 })).toBe('weight');
    expect(checkLook({ ...ok, hair: 'mohawk' })).toBe('hair');
    expect(checkLook({ ...ok, sex: 'other' })).toBe('sex');
    expect(settleLook({ ...ok, age: 12, height: 200 })).toMatchObject({ age: 18, height: heightRange('female', 18)[1] });
  });

  it('have choices that all exist', () => {
    expect(HAIR.length).toBeGreaterThanOrEqual(2);
    expect(HAIR_COLOURS.every((c) => /^#[0-9a-f]{6}$/i.test(c.colour))).toBe(true);
    expect(SKINS.every((c) => /^#[0-9a-f]{6}$/i.test(c.colour))).toBe(true);
    const rand = mulberry32(5);
    const seen = new Set(Array.from({ length: 400 }, () => randomEyes(rand)));
    expect([...seen].every((e) => EYES.some((x) => x.id === e))).toBe(true);
    expect(seen.size).toBeGreaterThan(3);
  });

  it('have names: letters from any language, spaces, hyphens and apostrophes', () => {
    expect(checkName('Ada')).toBe('Ada');
    expect(checkName("  Mary-Jane   O'Neil ")).toBe("Mary-Jane O'Neil");
    expect(checkName('Zoë Ōta')).toBe('Zoë Ōta');
    expect(checkName('李小龙')).toBe('李小龙');
    expect(checkName('Bob<script>1')).toBe('Bobscript');
    expect(checkName('x'.repeat(40))).toBe('x'.repeat(NAME.max));
    expect(checkName('   ')).toBeNull();
    expect(checkName('42')).toBeNull();
    expect(checkName("-'-")).toBeNull();
    expect(checkName(7)).toBeNull();
    expect(tidyName(' Ann  ')).toBe('Ann ');
  });

  it('age in real time', () => {
    const look = defaultLook('male');
    expect(ageNow(look, 0, 365.25 * 24 * 3600 * 1000)).toBeCloseTo(look.age + 1, 6);
  });
});

describe('the pond', () => {
  it('holds water in the middle of the clearing, deepest in the middle', () => {
    expect(waterDepthAt(POND.x, POND.z)).toBeCloseTo(POND.depth, 5);
    expect(waterDepthAt(POND.x + POND.radius * 2, POND.z)).toBe(0);
    expect(heightAt(POND.x + POND.radius * 2, POND.z)).toBeGreaterThan(WATER_LEVEL);
  });

  it('lets people wade the shallows but not the deep water', () => {
    expect(pondBarrier.push(POND.x, POND.z)).not.toBeNull();
    const out = pondBarrier.push(POND.x + 1, POND.z)!;
    expect(waterDepthAt(out.x, out.z)).toBeLessThanOrEqual(POND.wadeDepth + 0.01);
    expect(pondBarrier.push(POND.x + POND.radius * 1.5, POND.z)).toBeNull();
  });

  it('never starts a new person in the water or in a tree', () => {
    const rand = mulberry32(11);
    const solids = worldSolids();
    for (let i = 0; i < 200; i++) {
      const s = pickSpawn(rand, solids);
      expect(pondReach(s.x, s.z)).toBeGreaterThan(1.2);
      expect(solids.every((t) => Math.hypot(t.x - s.x, t.z - s.z) > t.r)).toBe(true);
    }
  });
});
