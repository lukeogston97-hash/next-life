// Where a new person starts: a random spot in the clearing, clear of trees and rocks, facing its middle
// (content/world.json, spawn). Plain TypeScript: the server picks the spot.
import world from '../../content/world.json';
import { logSpots, rockSpots, solidsFrom, treeSpots } from './layout';
import type { Solid } from './walk';

let solids: Solid[] | null = null;
/** Everything solid in the world (worked out once). */
export function worldSolids(): Solid[] {
  return (solids ??= solidsFrom(treeSpots(), rockSpots(), logSpots()));
}

/** A starting spot and the way to face, from a random number source. */
export function pickSpawn(rand: () => number, around: readonly Solid[] = worldSolids()): { x: number; z: number; yaw: number } {
  const { min, max, clearance } = world.spawn;
  for (let n = 0; n < 200; n++) {
    const a = rand() * Math.PI * 2;
    // Even over the ring's area, not bunched at its inner edge.
    const r = Math.sqrt(min * min + rand() * (max * max - min * min));
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (around.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + clearance)) continue;
    return { x, z, yaw: Math.atan2(x, z) };
  }
  // The ring is never that full, but just in case: due south of the middle.
  return { x: 0, z: max, yaw: 0 };
}
