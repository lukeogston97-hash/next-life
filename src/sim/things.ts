// What's in the world to look at (and later to use): each thing's kind, and a simple shape round it for
// finding what a tap or a click points at. Kinds are named in content/words.json (things). Plain
// TypeScript, so the server can share it when players can do things with them.
import world from '../../content/world.json';
import { WATER_LEVEL, bareAt, heightAt, pondReach, reedsAt } from './land';
import { TREE_KINDS, forestAt, logPose, type FernSpot, type LitterSpot, type LogSpot, type RockSpot, type TreeSpot } from './layout';

/** A kind of thing, as named in content/words.json (things): oak, pine, bush, rock, pond and so on. */
export type ThingKind = string;

/**
 * Rough shapes round things: a trunk (an upright cylinder), a ball squashed or stretched up and down,
 * or a log (a rod with round ends, lying any way).
 */
export type Shape =
  | { type: 'trunk'; x: number; z: number; r: number; bottom: number; top: number }
  | { type: 'ball'; x: number; y: number; z: number; r: number; ry: number }
  | { type: 'log'; ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number };

export interface Thing {
  kind: ThingKind;
  shapes: Shape[];
}

/** Rocks this wide or more are boulders. */
export const BOULDER = 1.2;
/** The furthest along the view a thing is looked for, in metres. */
export const LOOK_RANGE = 45;
/** How close you must be to inspect something: metres from your eyes to the spot (content/world.json). */
export const REACH = world.inspect.reach;

/** The things in the world: trees, bushes, rocks, ferns and logs from the layout (src/sim/layout.ts). */
export function thingsFrom(
  trees: readonly TreeSpot[],
  rocks: readonly RockSpot[],
  groundAt = heightAt,
  ferns: readonly FernSpot[] = [],
  logs: readonly LogSpot[] = [],
  sticks: readonly LitterSpot[] = [],
  pebbles: readonly LitterSpot[] = [],
): Thing[] {
  const out: Thing[] = [];
  // Small things get shapes a little bigger than they are, so they're easy to tap.
  for (const s of sticks) {
    const half = s.size / 2;
    const dx = Math.cos(s.turn) * half;
    const dz = -Math.sin(s.turn) * half;
    const r = Math.max(0.07, s.size * 0.022);
    out.push({ kind: 'stick', shapes: [{ type: 'log', ax: s.x - dx, ay: groundAt(s.x - dx, s.z - dz) + 0.02, az: s.z - dz, bx: s.x + dx, by: groundAt(s.x + dx, s.z + dz) + 0.02, bz: s.z + dz, r }] });
  }
  for (const p of pebbles) {
    const g = groundAt(p.x, p.z);
    out.push({ kind: 'pebble', shapes: [{ type: 'ball', x: p.x, y: g + p.size * 0.15, z: p.z, r: Math.max(0.08, p.size * 0.55), ry: Math.max(0.06, p.size * 0.35) }] });
  }
  for (const l of logs) {
    const p = logPose(l, groundAt);
    out.push({ kind: 'log', shapes: [{ type: 'log', ax: p.ax, ay: p.ay, az: p.az, bx: p.bx, by: p.by, bz: p.bz, r: Math.max(p.ra, p.rb) }] });
  }
  for (const f of ferns) {
    const g = groundAt(f.x, f.z);
    out.push({ kind: 'fern', shapes: [{ type: 'ball', x: f.x, y: g + 0.25 * f.size, z: f.z, r: 0.62 * f.size, ry: 0.32 * f.size }] });
  }
  for (const t of trees) {
    const def = TREE_KINDS[t.kind];
    if (!def) continue;
    const g = groundAt(t.x, t.z);
    const h = t.height;
    // The crown: where it sits (share of the height), how wide and how tall (shares of the height).
    const [at, wide, tall] = def.crown ?? (def.bush ? [0.5, 0.5, 0.5] : [0.62, 0.3, 0.34]);
    const shapes: Shape[] = [{ type: 'ball', x: t.x, y: g + h * at, z: t.z, r: h * wide, ry: h * tall }];
    if (!def.bush) shapes.push({ type: 'trunk', x: t.x, z: t.z, r: Math.max(0.15, h * 0.034), bottom: g - 0.2, top: g + h * at });
    out.push({ kind: def.thing ?? t.kind, shapes });
  }
  for (const r of rocks) {
    const g = groundAt(r.x, r.z);
    const ry = r.size * 0.42 * r.flat;
    out.push({ kind: r.size >= BOULDER ? 'boulder' : 'rock', shapes: [{ type: 'ball', x: r.x, y: g + ry * 0.35, z: r.z, r: r.size * 0.52, ry }] });
  }
  return out;
}

export interface Ray {
  x: number;
  y: number;
  z: number;
  /** Which way it points: a unit vector. */
  dx: number;
  dy: number;
  dz: number;
}

/** How far along the ray it first meets a log, or Infinity (a capsule: a rod with round ends). */
function meetsLog(ray: Ray, s: Extract<Shape, { type: 'log' }>): number {
  const bax = s.bx - s.ax;
  const bay = s.by - s.ay;
  const baz = s.bz - s.az;
  const oax = ray.x - s.ax;
  const oay = ray.y - s.ay;
  const oaz = ray.z - s.az;
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * ray.dx + bay * ray.dy + baz * ray.dz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = ray.dx * oax + ray.dy * oay + ray.dz * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const a = baba - bard * bard;
  const b = baba * rdoa - baoa * bard;
  const c = baba * oaoa - baoa * baoa - s.r * s.r * baba;
  const h = b * b - a * c;
  if (h < 0) return Infinity;
  const t = (-b - Math.sqrt(h)) / Math.max(a, 1e-9);
  const y = baoa + t * bard;
  // The rod itself.
  if (y > 0 && y < baba) return t >= 0 ? t : Infinity;
  // One of the round ends.
  const ox = y <= 0 ? oax : ray.x - s.bx;
  const oy = y <= 0 ? oay : ray.y - s.by;
  const oz = y <= 0 ? oaz : ray.z - s.bz;
  const b2 = ray.dx * ox + ray.dy * oy + ray.dz * oz;
  const h2 = b2 * b2 - (ox * ox + oy * oy + oz * oz - s.r * s.r);
  if (h2 <= 0) return Infinity;
  const end = -b2 - Math.sqrt(h2);
  return end >= 0 ? end : Infinity;
}

/** How far along the ray it first meets the shape, or Infinity if it doesn't. */
function meets(ray: Ray, s: Shape): number {
  if (s.type === 'log') return meetsLog(ray, s);
  if (s.type === 'ball') {
    // Stretch the world so the ball is round, then meet a sphere (distances along the ray don't change).
    const k = s.r / s.ry;
    const ox = ray.x - s.x;
    const oy = (ray.y - s.y) * k;
    const oz = ray.z - s.z;
    const dy = ray.dy * k;
    const a = ray.dx * ray.dx + dy * dy + ray.dz * ray.dz;
    const b = 2 * (ox * ray.dx + oy * dy + oz * ray.dz);
    const c = ox * ox + oy * oy + oz * oz - s.r * s.r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return Infinity;
    const root = Math.sqrt(disc);
    const near = (-b - root) / (2 * a);
    const far = (-b + root) / (2 * a);
    return near >= 0 ? near : far >= 0 ? 0 : Infinity;
  }
  // An upright cylinder: meet its circle seen from above, then check the height.
  const ox = ray.x - s.x;
  const oz = ray.z - s.z;
  const a = ray.dx * ray.dx + ray.dz * ray.dz;
  if (a < 1e-9) return Infinity;
  const b = 2 * (ox * ray.dx + oz * ray.dz);
  const c = ox * ox + oz * oz - s.r * s.r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0) return Infinity;
  const y = ray.y + ray.dy * t;
  return y >= s.bottom && y <= s.top ? t : Infinity;
}

/** Where the ray meets the ground, if it does within the range. */
function meetsGround(ray: Ray, groundAt: (x: number, z: number) => number, range: number): number {
  const step = 0.25;
  let prev = 0;
  for (let t = step; t <= range; t += step) {
    const y = ray.y + ray.dy * t;
    if (y < groundAt(ray.x + ray.dx * t, ray.z + ray.dz * t)) {
      // Close in on where it crossed.
      let lo = prev;
      let hi = t;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (ray.y + ray.dy * mid < groundAt(ray.x + ray.dx * mid, ray.z + ray.dz * mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    prev = t;
  }
  return Infinity;
}

export interface Seen {
  kind: ThingKind;
  /** The ground (grass, reeds, mud, dirt or the forest floor), rather than a thing on it or the pond. */
  ground: boolean;
  /** How far away, in metres. */
  distance: number;
  x: number;
  y: number;
  z: number;
}

/**
 * What the ray first meets: a thing, the pond's water, or the ground (grass, reeds, mud or dirt).
 * Null if nothing within the range.
 */
export function lookAlong(ray: Ray, things: readonly Thing[], groundAt = heightAt, range = LOOK_RANGE): Seen | null {
  let best = Math.min(range, meetsGround(ray, groundAt, range));
  let kind: ThingKind | null = best < range ? 'ground' : null;
  for (const thing of things) {
    for (const s of thing.shapes) {
      const t = meets(ray, s);
      if (t < best) {
        best = t;
        kind = thing.kind;
      }
    }
  }
  // The pond's water, if the ray comes down onto it before anything else.
  if (ray.dy < 0) {
    const t = (WATER_LEVEL - ray.y) / ray.dy;
    if (t >= 0 && t < best) {
      const x = ray.x + ray.dx * t;
      const z = ray.z + ray.dz * t;
      if (pondReach(x, z) < 1.2 && heightAt(x, z) < WATER_LEVEL) {
        best = t;
        kind = 'pond';
      }
    }
  }
  if (kind === null) return null;
  const x = ray.x + ray.dx * best;
  const y = ray.y + ray.dy * best;
  const z = ray.z + ray.dz * best;
  const onGround = kind === 'ground';
  if (onGround) kind = groundKind(x, z);
  return { kind, ground: onGround, distance: best, x, y, z };
}

/**
 * What you inspect when you tap or aim along the ray: what it meets first, if that's within reach of
 * your eyes. Null if nothing is, so things too far away can't be inspected.
 */
export function inspectAlong(ray: Ray, eyes: { x: number; y: number; z: number }, things: readonly Thing[], groundAt = heightAt): Seen | null {
  // Only look as far along the ray as could be within reach (in third person it starts behind you).
  const range = Math.hypot(eyes.x - ray.x, eyes.y - ray.y, eyes.z - ray.z) + REACH + 0.5;
  const seen = lookAlong(ray, things, groundAt, range);
  if (!seen) return null;
  return Math.hypot(seen.x - eyes.x, seen.y - eyes.y, seen.z - eyes.z) <= REACH ? seen : null;
}

/** What the ground is at a spot: reeds, mud by the water, bare dirt, the forest floor, or grass. */
export function groundKind(x: number, z: number): ThingKind {
  if (reedsAt(x, z) > 0.45) return 'reeds';
  if (bareAt(x, z) > 0.5) return pondReach(x, z) < 1.15 ? 'mud' : 'dirt';
  return forestAt(x, z) > 0.5 ? 'litter' : 'grass';
}
