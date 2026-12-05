// The shape of the land: heights and bare ground. Plain TypeScript, so the server can share it.
// It must never change for land that already exists (things on it would end up floating or buried).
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

/** Ground height in metres at x, z. */
export function heightAt(x: number, z: number): number {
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

/** How bare the ground is (dirt, no grass), 0 to 1. */
export function bareAt(x: number, z: number): number {
  const patches = smoothstep(0.32, 0.62, fbm(nBare, x / 9 + 31, z / 9 - 17, 2));
  // A little more bare ground on the slopes past the edge.
  const r = Math.hypot(x, z);
  return Math.min(1, patches + 0.25 * smoothstep(60, 120, r) * smoothstep(0.1, 0.5, fbm(nBare, x / 5, z / 5, 1)));
}
