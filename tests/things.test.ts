// Checks inspecting: what you look at is what you get, and everything has a name to show.
import { describe, expect, it } from 'vitest';
import words from '../content/words.json';
import { POND, WATER_LEVEL, heightAt } from '../src/sim/land';
import { BIG_TREE, TREE_KINDS, rockSpots, treeSpots } from '../src/sim/layout';
import { BOULDER, groundKind, lookAlong, thingsFrom, type Ray } from '../src/sim/things';

const things = thingsFrom(treeSpots(), rockSpots());
const names = words.things as Record<string, string>;

/** A ray from a point towards another. */
function ray(from: [number, number, number], to: [number, number, number]): Ray {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  return { x: from[0], y: from[1], z: from[2], dx: d[0] / l, dy: d[1] / l, dz: d[2] / l };
}

describe('inspecting', () => {
  it('sees the big oak when looking at its trunk', () => {
    const g = heightAt(BIG_TREE.x, BIG_TREE.z);
    const seen = lookAlong(ray([BIG_TREE.x, g + 1.6, BIG_TREE.z + 9], [BIG_TREE.x, g + 1.6, BIG_TREE.z]), things);
    expect(seen?.kind).toBe('oak');
    expect(seen!.distance).toBeGreaterThan(7);
    expect(seen!.distance).toBeLessThan(9.1);
  });

  it('sees the pond when looking down at the water', () => {
    expect(lookAlong(ray([POND.x, WATER_LEVEL + 3, POND.z + 2], [POND.x, WATER_LEVEL, POND.z]), things)?.kind).toBe('pond');
  });

  it('sees the ground underfoot, and nothing in the sky', () => {
    // Somewhere in the meadow with grass.
    let spot: [number, number] | null = null;
    for (let a = 0; a < 40 && !spot; a++) {
      const x = Math.cos(a) * 18;
      const z = Math.sin(a) * 18;
      if (groundKind(x, z) === 'grass') spot = [x, z];
    }
    expect(spot).not.toBeNull();
    const [x, z] = spot!;
    const g = heightAt(x, z);
    expect(lookAlong(ray([x + 0.5, g + 1.6, z + 0.5], [x, g, z]), things)?.kind).toBe('grass');
    expect(lookAlong(ray([x, g + 1.6, z], [x + 1, g + 30, z]), things)).toBeNull();
  });

  it('tells boulders from rocks', () => {
    const rocks = rockSpots();
    const big = rocks.find((r) => r.size >= BOULDER)!;
    const small = rocks.find((r) => r.size < BOULDER * 0.6)!;
    for (const [r, kind] of [[big, 'boulder'], [small, 'rock']] as const) {
      const g = heightAt(r.x, r.z);
      const seen = lookAlong(ray([r.x + 3, g + 1.4, r.z], [r.x, g + r.size * 0.15, r.z]), things);
      expect(seen?.kind).toBe(kind);
    }
  });

  it('has a name for everything that can be seen', () => {
    for (const k of Object.values(TREE_KINDS)) expect(names[k.thing ?? ''], `content/words.json things.${k.thing}`).toBeTruthy();
    for (const k of ['rock', 'boulder', 'pond', 'grass', 'reeds', 'mud', 'dirt']) expect(names[k], k).toBeTruthy();
  });
});
