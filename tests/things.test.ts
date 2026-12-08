// Checks inspecting: what you look at is what you get, and everything has a name to show.
import { describe, expect, it } from 'vitest';
import words from '../content/words.json';
import { ROAD, heightAt, nearRoad, roadNear } from '../src/sim/land';
import { BIG_TREE, TREE_KINDS, logPose, logSpots, pebbleSpots, rockSpots, stickSpots, treeSpots } from '../src/sim/layout';
import { BOULDER, REACH, groundKind, inspectAlong, lookAlong, thingsFrom, type Ray } from '../src/sim/things';

const sticks = stickSpots();
const pebbles = pebbleSpots();
const things = thingsFrom(treeSpots(), rockSpots(), heightAt, [], logSpots(), sticks, pebbles);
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

  it('sees the road when looking down at it', () => {
    const { x, z } = roadNear(-20, 0);
    const g = heightAt(x, z);
    expect(lookAlong(ray([x, g + 3, z + 2], [x, g, z]), things)?.kind).toBe('road');
  });

  it('keeps the road clear: no tree, bush, rock, log, stick or pebble on it', () => {
    const edge = ROAD.width / 2;
    for (const t of treeSpots()) expect(roadNear(t.x, t.z).across, `${t.kind} at ${t.x}, ${t.z}`).toBeGreaterThan(edge + 1);
    for (const r of rockSpots()) expect(roadNear(r.x, r.z).across).toBeGreaterThan(edge);
    for (const l of logSpots()) expect(nearRoad(l.x, l.z)).toBe(false);
    for (const p of [...sticks, ...pebbles]) expect(nearRoad(p.x, p.z)).toBe(false);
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

  it('sees a fallen log from above and from the side, and not past its end', () => {
    const logs = logSpots();
    expect(logs.length).toBeGreaterThan(10);
    const l = logs[0];
    const p = logPose(l, heightAt);
    const mx = (p.ax + p.bx) / 2;
    const my = (p.ay + p.by) / 2;
    const mz = (p.az + p.bz) / 2;
    expect(lookAlong(ray([mx + 0.3, my + 1.6, mz + 0.3], [mx, my, mz]), things)?.kind).toBe('log');
    // Side on, from 3 m away across it.
    const sx = -Math.sin(l.turn);
    const sz = Math.cos(l.turn);
    expect(lookAlong(ray([mx + sx * 3, my + 0.6, mz + sz * 3], [mx, my, mz]), things)?.kind).toBe('log');
    // Along the ground well past one end, it's the forest floor, not the log.
    const ex = p.bx + Math.cos(l.turn) * 2;
    const ez = p.bz + Math.sin(l.turn) * 2;
    const g = heightAt(ex, ez);
    expect(lookAlong(ray([ex + sx * 0.5, g + 1.6, ez + sz * 0.5], [ex, g, ez]), things)?.kind).not.toBe('log');
  });

  it('only inspects what is within reach of your eyes', () => {
    const g = heightAt(BIG_TREE.x, BIG_TREE.z);
    const toward = (back: number) => {
      const eyes = { x: BIG_TREE.x, y: g + 1.6, z: BIG_TREE.z + back };
      return inspectAlong(ray([eyes.x, eyes.y, eyes.z], [BIG_TREE.x, g + 1.6, BIG_TREE.z]), eyes, things)?.kind;
    };
    // The big oak's trunk: from 2 m away it's in reach, from 8 m it isn't.
    expect(toward(2)).toBe('oak');
    expect(toward(8)).toBeUndefined();
    // In third person the view starts behind you: what's within reach of your eyes still counts.
    const eyes = { x: BIG_TREE.x, y: g + 1.6, z: BIG_TREE.z + 1.8 };
    const camera: [number, number, number] = [BIG_TREE.x, g + 2.4, BIG_TREE.z + 5];
    expect(inspectAlong(ray(camera, [BIG_TREE.x, g + 1.4, BIG_TREE.z]), eyes, things)?.kind).toBe('oak');
    expect(REACH).toBeGreaterThan(1.5);
    expect(REACH).toBeLessThan(4);
  });

  it('sees a stick or a pebble at your feet', () => {
    expect(sticks.length).toBeGreaterThan(500);
    expect(pebbles.length).toBeGreaterThan(500);
    // Standing beside one, looking down at it (the first one that nothing else lies on).
    for (const [list, kind] of [[sticks, 'stick'], [pebbles, 'pebble']] as const) {
      const found = list.some((p) => {
        const g = heightAt(p.x, p.z);
        const eyes = { x: p.x + 0.6, y: g + 1.6, z: p.z };
        return inspectAlong(ray([eyes.x, eyes.y, eyes.z], [p.x, g + 0.02, p.z]), eyes, things)?.kind === kind;
      });
      expect(found, kind).toBe(true);
    }
  });

  it('has a name for everything that can be seen', () => {
    for (const k of Object.values(TREE_KINDS)) expect(names[k.thing ?? ''], `content/words.json things.${k.thing}`).toBeTruthy();
    for (const k of ['rock', 'boulder', 'grass', 'road', 'dirt', 'log', 'fern', 'stick', 'pebble']) expect(names[k], k).toBeTruthy();
    // Tapping the forest floor shows nothing (Luke, 6 Dec 2026).
    expect(names.litter).toBeUndefined();
  });
});
