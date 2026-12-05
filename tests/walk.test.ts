import { describe, expect, it } from 'vitest';
import { WORLD_HALF } from '../src/sim/land';
import { WALK, walkStep, type Walker } from '../src/sim/walk';

function walkFor(seconds: number, start: Walker, wantX: number, wantZ: number, run = false, solids = [] as { x: number; z: number; r: number }[]) {
  let w = start;
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) w = walkStep(w, wantX, wantZ, run, dt, solids);
  return w;
}

describe('walking', () => {
  it('walks and runs at real speeds', () => {
    const walked = walkFor(10, { x: 0, z: 0, vx: 0, vz: 0 }, 0, -1);
    expect(-walked.z).toBeGreaterThan(WALK.walkSpeed * 9);
    expect(-walked.z).toBeLessThan(WALK.walkSpeed * 10.01);
    const ran = walkFor(5, { x: 0, z: 0, vx: 0, vz: 0 }, 1, 0, true);
    expect(ran.x).toBeGreaterThan(WALK.runSpeed * 4.5);
  });

  it('goes no faster when the wanted direction is longer than 1', () => {
    const w = walkFor(3, { x: 0, z: 0, vx: 0, vz: 0 }, 5, 5);
    expect(Math.hypot(w.vx, w.vz)).toBeLessThanOrEqual(WALK.walkSpeed + 1e-6);
  });

  it("can't walk through a tree", () => {
    const tree = { x: 0, z: -5, r: 0.4 };
    const w = walkFor(10, { x: 0, z: 0, vx: 0, vz: 0 }, 0, -1, false, [tree]);
    expect(Math.hypot(w.x - tree.x, w.z - tree.z)).toBeGreaterThanOrEqual(tree.r + WALK.radius - 1e-6);
    expect(w.z).toBeGreaterThan(tree.z);
  });

  it('slides round a rock when walking past at an angle', () => {
    const rock = { x: 0, z: -3, r: 0.5 };
    const w = walkFor(6, { x: -0.3, z: 0, vx: 0, vz: 0 }, 0, -1, false, [rock]);
    expect(w.z).toBeLessThan(rock.z - 1);
  });

  it("can't leave the world", () => {
    const w = walkFor(60, { x: 0, z: 0, vx: 0, vz: 0 }, 1, 1, true);
    expect(w.x).toBeLessThanOrEqual(WORLD_HALF - WALK.edgeMargin);
    expect(w.z).toBeLessThanOrEqual(WORLD_HALF - WALK.edgeMargin);
  });
});
