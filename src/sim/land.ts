// The shape of the land: heights, bare ground and the pond. Plain TypeScript, so the server shares it.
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
const SEED_REEDS = 6_610_293;

const nHeight = noise2(SEED_HEIGHT);
const nHills = noise2(SEED_HILLS);
const nBare = noise2(SEED_BARE);
const nReeds = noise2(SEED_REEDS);

/** The pond's settings (content/world.json). */
export const POND = world.pond;
const nPond = noise2(POND.seed);
const POND_REACH = POND.radius * (1 + POND.wobble) + POND.bank;

/** The land before the pond is dug. */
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

/** How far the water's edge is from the pond's centre, in a direction (radians). */
export function pondEdge(angle: number): number {
  return POND.radius * (1 + POND.wobble * nPond(Math.cos(angle) * 1.15, Math.sin(angle) * 1.15));
}

/** The water's surface height: just below the lowest point of the land round the edge, so it never spills. */
export const WATER_LEVEL = (() => {
  let low = Infinity;
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    const r = pondEdge(a);
    low = Math.min(low, groundHeight(POND.x + Math.cos(a) * r, POND.z + Math.sin(a) * r));
  }
  return low - 0.04;
})();

/** Where a point is against the pond: 0 at its centre, 1 at the water's edge, more outside. */
export function pondReach(x: number, z: number): number {
  const dx = x - POND.x;
  const dz = z - POND.z;
  return Math.hypot(dx, dz) / pondEdge(Math.atan2(dz, dx));
}

/** Ground height in metres at x, z (the bottom of the pond under water). */
export function heightAt(x: number, z: number): number {
  const base = groundHeight(x, z);
  const dx = x - POND.x;
  const dz = z - POND.z;
  const d = Math.hypot(dx, dz);
  if (d > POND_REACH) return base;
  const edge = pondEdge(Math.atan2(dz, dx));
  if (d < edge) {
    // The bed: a shallow shelf by the edge, deepest in the middle.
    const t = d / edge;
    return WATER_LEVEL - POND.depth * Math.pow(1 - t * t, 1.3);
  }
  // The bank rises from the water's edge back to the land around.
  const u = smoothstep(0, 1, (d - edge) / POND.bank);
  return WATER_LEVEL + Math.max(0, base - WATER_LEVEL) * u + 0.02 * u;
}

/** How far out from the pond's centre the water is too deep to wade, as a share of the way to the edge. */
const WADE_REACH = Math.sqrt(1 - Math.pow(Math.min(1, POND.wadeDepth / POND.depth), 1 / 1.3));

/** Keeps people out of water deeper than they can wade (for src/sim/walk.ts). */
export const pondBarrier = {
  push(x: number, z: number) {
    const dx = x - POND.x;
    const dz = z - POND.z;
    const d = Math.hypot(dx, dz);
    if (d > POND.radius * (1 + POND.wobble)) return null;
    const a = Math.atan2(dz, dx);
    const limit = pondEdge(a) * WADE_REACH;
    if (d >= limit) return null;
    const nx = d > 1e-6 ? dx / d : 1;
    const nz = d > 1e-6 ? dz / d : 0;
    return { x: POND.x + nx * limit, z: POND.z + nz * limit, nx, nz };
  },
};

/** How deep the water is at x, z (0 on dry land). */
export function waterDepthAt(x: number, z: number): number {
  if (pondReach(x, z) >= 1) return 0;
  return Math.max(0, WATER_LEVEL - heightAt(x, z));
}

/** How bare the ground is (dirt, no grass), 0 to 1. */
export function bareAt(x: number, z: number): number {
  const patches = smoothstep(0.32, 0.62, fbm(nBare, x / 9 + 31, z / 9 - 17, 2));
  // A little more bare ground on the slopes past the edge.
  const r = Math.hypot(x, z);
  const slopes = 0.25 * smoothstep(60, 120, r) * smoothstep(0.1, 0.5, fbm(nBare, x / 5, z / 5, 1));
  // Mud at the water's edge and under the water.
  const reach = pondReach(x, z);
  const mud = 1 - smoothstep(0.98, 1.06, reach);
  return Math.min(1, Math.max(patches + slopes, mud));
}

/** How much of the ground grows reeds, 0 to 1: a band round the pond's edge, in clumps (content/world.json). */
export function reedsAt(x: number, z: number): number {
  const { inner, outer } = world.grass.reeds;
  const reach = pondReach(x, z);
  const band = smoothstep(inner - 0.05, inner + 0.03, reach) * (1 - smoothstep(outer - 0.06, outer, reach));
  if (band <= 0) return 0;
  return band * smoothstep(-0.2, 0.3, nReeds(x / 2.1, z / 2.1));
}
