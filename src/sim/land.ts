// The shape of the land: heights, bare ground and the road. Plain TypeScript, so the server shares it.
// It must never change for land that already exists (things on it would end up floating or buried):
// change it only while the world can still be reset (before 1.0).
import world from '../../content/world.json';
import { fbm, noise2, smoothstep } from './noise';

/** The world players can walk in: 100 m x 100 m, centred on 0,0. */
export const WORLD_HALF = 50;
/** The land drawn round it, so the world doesn't end at a cliff. */
export const LAND_HALF = 130;

const SEED_HEIGHT = 1_204_771;
const SEED_HILLS = 9_330_115;
const SEED_BARE = 4_482_067;

const nHeight = noise2(SEED_HEIGHT);
const nHills = noise2(SEED_HILLS);
const nBare = noise2(SEED_BARE);

/** The land before the road is levelled. */
function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  // Gentle rolls everywhere.
  let h = fbm(nHeight, x / 38, z / 38, 3) * 0.9;
  // A soft, wide dip in the middle of the clearing.
  h -= 0.35 * Math.exp(-(r * r) / (2 * 18 * 18));
  // Past the edge of the world the land rises into low hills.
  const rise = smoothstep(52, 128, r);
  h += rise * rise * (8 + 5 * fbm(nHills, x / 60 + 7, z / 60 - 3, 2));
  return h;
}

/** The road's settings (content/world.json): a straight line through the clearing (Luke, 8 Dec 2026). */
export const ROAD = world.road;
const ROAD_A = { x: ROAD.from[0], z: ROAD.from[1] };
const ROAD_LENGTH = Math.hypot(ROAD.to[0] - ROAD_A.x, ROAD.to[1] - ROAD_A.z);
/** Its direction, as a unit x, z. */
export const ROAD_DIR = { x: (ROAD.to[0] - ROAD_A.x) / ROAD_LENGTH, z: (ROAD.to[1] - ROAD_A.z) / ROAD_LENGTH };
export const ROAD_START = ROAD_A;
export { ROAD_LENGTH };

/** Where a point is against the road: how far from its middle line, how far along it, and the nearest point on that line. */
export function roadNear(x: number, z: number): { across: number; along: number; x: number; z: number } {
  const along = Math.max(0, Math.min(ROAD_LENGTH, (x - ROAD_A.x) * ROAD_DIR.x + (z - ROAD_A.z) * ROAD_DIR.z));
  const px = ROAD_A.x + ROAD_DIR.x * along;
  const pz = ROAD_A.z + ROAD_DIR.z * along;
  return { across: Math.hypot(x - px, z - pz), along, x: px, z: pz };
}

/** How much a point is road, 0 to 1, with a soft edge (for the grass and the land texture). */
export function roadAt(x: number, z: number): number {
  return 1 - smoothstep(ROAD.width / 2 - 0.3, ROAD.width / 2 + 0.6, roadNear(x, z).across);
}

/** Whether something gap metres across at x, z would be on the road or too close to it. */
export function nearRoad(x: number, z: number, gap = 0): boolean {
  return roadNear(x, z).across < ROAD.width / 2 + ROAD.clear + gap;
}

/** Ground height in metres at x, z: the land, levelled across the road. */
export function heightAt(x: number, z: number): number {
  const base = groundHeight(x, z);
  const r = roadNear(x, z);
  const level = 1 - smoothstep(ROAD.width / 2 + 0.4, ROAD.verge, r.across);
  if (level <= 0) return base;
  return base + (groundHeight(r.x, r.z) - base) * level;
}

/** How bare the ground is (dirt, no grass), 0 to 1. */
export function bareAt(x: number, z: number): number {
  const patches = smoothstep(0.32, 0.62, fbm(nBare, x / 9 + 31, z / 9 - 17, 2));
  // A little more bare ground on the slopes past the edge.
  const r = Math.hypot(x, z);
  const slopes = 0.25 * smoothstep(60, 120, r) * smoothstep(0.1, 0.5, fbm(nBare, x / 5, z / 5, 1));
  return Math.min(1, patches + slopes);
}
