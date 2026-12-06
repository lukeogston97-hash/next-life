// Checks finding a way on foot: round things, never into deep water, straight where it can be.
import { describe, expect, it } from 'vitest';
import { POND, pondBarrier } from '../src/sim/land';
import { logSpots, rockSpots, solidsFrom, treeSpots } from '../src/sim/layout';
import { PathGrid, type Point } from '../src/sim/paths';
import { WALK } from '../src/sim/walk';

/** Every leg of the way clear of the solid things (with a person's width). */
function clearOf(start: Point, way: Point[], solids: { x: number; z: number; r: number }[]): boolean {
  let from = start;
  for (const to of way) {
    for (let t = 0; t <= 1; t += 0.02) {
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      if (solids.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + WALK.radius)) return false;
    }
    from = to;
  }
  return true;
}

describe('paths', () => {
  it('goes straight when nothing is in the way', () => {
    const grid = new PathGrid([]);
    expect(grid.find({ x: 0, z: 0 }, { x: 10, z: -4 })).toEqual([{ x: 10, z: -4 }]);
  });

  it('goes round a tree in the way', () => {
    const tree = { x: 0, z: -3, r: 0.5 };
    const grid = new PathGrid([tree]);
    const way = grid.find({ x: 0, z: 0 }, { x: 0, z: -6 })!;
    expect(way.length).toBeGreaterThan(1);
    expect(way[way.length - 1]).toEqual({ x: 0, z: -6 });
    expect(clearOf({ x: 0, z: 0 }, way, [tree])).toBe(true);
  });

  it('stops beside a thing when asked to go into it', () => {
    const rock = { x: 5, z: 5, r: 1 };
    const grid = new PathGrid([rock]);
    const way = grid.find({ x: 0, z: 0 }, { x: 5, z: 5 })!;
    const end = way[way.length - 1];
    expect(Math.hypot(end.x - rock.x, end.z - rock.z)).toBeGreaterThan(rock.r + WALK.radius);
    expect(Math.hypot(end.x - rock.x, end.z - rock.z)).toBeLessThan(rock.r + WALK.radius + 0.8);
  });

  it('never goes into deep water, and stops at the edge when asked to go into the pond', () => {
    const grid = new PathGrid([], [pondBarrier]);
    expect(grid.free(POND.x, POND.z)).toBe(false);
    const way = grid.find({ x: POND.x, z: POND.z + 15 }, { x: POND.x, z: POND.z })!;
    expect(way).not.toBeNull();
    for (const p of way) expect(pondBarrier.push(p.x, p.z)).toBeNull();
  });

  it('finds a way across the real world, round its trees, rocks and logs', () => {
    const solids = solidsFrom(treeSpots(), rockSpots(), logSpots());
    const grid = new PathGrid(solids, [pondBarrier]);
    const start = grid.nearestFree(0, 20)!;
    for (const to of [{ x: -40, z: 6 }, { x: 38, z: -35 }, { x: -20, z: -44 }]) {
      const way = grid.find(start, to);
      expect(way, `${to.x}, ${to.z}`).not.toBeNull();
      expect(clearOf(start, way!, solids)).toBe(true);
    }
  });
});
