// Where the trees, bushes and rocks are. Laid out from fixed seeds, so the same world comes out
// every time and nothing ever moves. New kinds of thing get a seed of their own.
import world from '../../content/world.json';
import { LAND_HALF, POND, WORLD_HALF, bareAt, pondEdge, pondReach } from './land';
import type { Solid } from './walk';
import { mulberry32, noise2, smoothstep } from './noise';

/** A kind of tree or bush, as named in content/world.json (trees.kinds). */
export type TreeKind = string;
export type RockKind = 0 | 1 | 2;

export interface TreeKindDef {
  /** cone (pines and firs), round (a trunk under a crown of balls) or bush (balls on the ground): src/world/trees.ts. */
  shape: 'cone' | 'round' | 'bush';
  seed: number;
  height: number;
  /** Where the crown starts, and how wide it is (its radius), as shares of the height. */
  crownStart?: number;
  width: number;
  /** Stacked cones (cone), or balls in the crown (round and bush). */
  tiers?: number;
  blobs?: number;
  /** 2 for rounder balls (costs more to draw). */
  detail?: number;
  /** Colours: the bark, dark marks on it, the leaves (shade, then sunlit top) and small flowers. */
  trunk?: string;
  marks?: string;
  leaves: [string, string];
  flowers?: string;
  far?: boolean;
  bush?: boolean;
  /** What it is, as named in content/words.json (things): oak, pine, bush and so on. */
  thing?: string;
  /** Its crown, for finding what's looked at: where it sits, how wide and how tall, as shares of the height. */
  crown?: [number, number, number];
}

export const TREE_KINDS = world.trees.kinds as unknown as Record<TreeKind, TreeKindDef>;

export interface TreeSpot { kind: TreeKind; x: number; z: number; turn: number; height: number; tint: number; far: boolean }
/** flat squashes a rock to make it lower (1 is as made). */
export interface RockSpot { kind: RockKind; x: number; z: number; turn: number; tilt: number; size: number; flat: number }

/** Picks a kind from shares (content/world.json), with one random number. */
function pickKind(shares: Record<string, unknown>, r: number): TreeKind {
  const entries = Object.entries(shares).filter((e): e is [string, number] => typeof e[1] === 'number');
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  let left = r * total;
  for (const [k, v] of entries) {
    left -= v;
    if (left < 0) return k;
  }
  return entries[entries.length - 1][0];
}

const SEED_TREES = 72_115_903;
const SEED_EDGE = 3_008_441;
const SEED_BUSHES = 51_660_217;
const SEED_ROCKS = 18_922_604;
const SEED_FERNS = 40_116_337;
const SEED_UNDERGROWTH = 27_480_559;
const SEED_LOGS = 63_201_874;
const SEED_STONES = 90_442_113;
const SEED_STICKS = 15_873_391;
const SEED_PEBBLES = 34_655_208;

/** How much of the forest floor is at x, z, 0 (the meadow) to 1 (well into the trees): needles and leaf
 *  litter instead of grass, and ferns. */
export function forestAt(x: number, z: number): number {
  const edge = forestEdge(Math.atan2(z, x));
  const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - (edge - 1)) / 8));
  return t * t * (3 - 2 * t);
}

/** Far trees are those well outside the world's square, which lower graphics settings draw fewer of. */
function isFar(x: number, z: number): boolean {
  return Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF + 12;
}

/** The clearing the camera drifts round: nothing tall goes in this ring. */
export const CAMERA_RING = world.cameraRing;

/** The big lone oak, on the pond's bank. */
export const BIG_TREE = { x: world.bigTree.x, z: world.bigTree.z };

const edgeNoise = noise2(SEED_EDGE);
/** How far out the forest starts, by direction: an uneven edge round the clearing. */
function forestEdge(angle: number): number {
  return world.clearing.edge + world.clearing.wobble * edgeNoise(Math.cos(angle) * 1.3, Math.sin(angle) * 1.3);
}

function scatter(
  seed: number,
  count: number,
  tries: number,
  accept: (x: number, z: number, r: number, rand: () => number) => boolean,
  minGap: (r: number) => number,
  taken: { x: number; z: number }[] = [],
): { x: number; z: number; rand: () => number }[] {
  const rand = mulberry32(seed);
  const out: { x: number; z: number; rand: () => number }[] = [];
  for (let n = 0; n < tries && out.length < count; n++) {
    const x = (rand() * 2 - 1) * (LAND_HALF - 4);
    const z = (rand() * 2 - 1) * (LAND_HALF - 4);
    const r = Math.hypot(x, z);
    if (!accept(x, z, r, rand)) continue;
    const gap = minGap(r);
    if (taken.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < gap * gap)) continue;
    taken.push({ x, z });
    out.push({ x, z, rand });
  }
  return out;
}

let laidOut: TreeSpot[] | null = null;
/** All the trees and bushes (laid out once, the same every time). */
export function treeSpots(): readonly TreeSpot[] {
  return (laidOut ??= layTrees());
}

function layTrees(): TreeSpot[] {
  const spots: TreeSpot[] = [];
  // The big lone oak on the pond's bank.
  spots.push({ kind: 'oak-large', ...BIG_TREE, turn: 1.1, height: world.bigTree.height, tint: 0.5, far: false });
  const taken = [{ ...BIG_TREE }];
  const density = world.trees.density;
  const forest = scatter(
    SEED_TREES,
    density.count,
    density.count * 60,
    (x, z, r, rand) => {
      if (r > LAND_HALF - 6) return false;
      const edge = forestEdge(Math.atan2(z, x));
      if (r < edge) return false;
      // Thicker further in.
      return rand() < 0.6 + 0.4 * Math.min(1, (r - edge) / 20);
    },
    (r) => (r < 62 ? density.near : density.far),
    taken,
  );
  const zones = world.trees.zones;
  for (const p of forest) {
    const r = Math.hypot(p.x, p.z);
    const far = isFar(p.x, p.z);
    const edge = forestEdge(Math.atan2(p.z, p.x));
    const kind = pickKind(far ? zones.far : r < edge + 12 ? zones.edge : zones.deep, p.rand());
    const base = TREE_KINDS[kind]?.height ?? 14;
    spots.push({ kind, x: p.x, z: p.z, turn: p.rand() * Math.PI * 2, height: base * (0.82 + p.rand() * 0.36), tint: p.rand(), far });
  }
  // Bushes along the forest edge and a couple near the big tree.
  const bushes = scatter(
    SEED_BUSHES,
    46,
    4000,
    (x, z, r) => {
      if (r > 95 || pondReach(x, z) < 1.3) return false;
      const edge = forestEdge(Math.atan2(z, x));
      const fromTree = Math.hypot(x - BIG_TREE.x, z - BIG_TREE.z);
      const nearTree = fromTree > 4.5 && fromTree < 10;
      return nearTree || (r > edge - 5 && r < edge + 22);
    },
    () => 3.2,
    taken,
  );
  for (const p of bushes) {
    const r = Math.hypot(p.x, p.z);
    if (r > CAMERA_RING.inner - 1 && r < CAMERA_RING.outer + 1) continue;
    const kind = pickKind(world.trees.bushes, p.rand());
    spots.push({
      kind, x: p.x, z: p.z, turn: p.rand() * Math.PI * 2,
      height: (TREE_KINDS[kind]?.height ?? 2) * (0.68 + p.rand() * 0.64), tint: p.rand(), far: isFar(p.x, p.z),
    });
  }
  // Undergrowth among the trees: bushes and young firs, only where people can get near them.
  const under = world.trees.undergrowth;
  const growing = scatter(
    SEED_UNDERGROWTH,
    under.count,
    under.count * 80,
    (x, z) => !isFar(x, z) && forestAt(x, z) > 0.45 && pondReach(x, z) > 1.3,
    () => under.gap,
    taken,
  );
  for (const p of growing) {
    const kind = pickKind(under.kinds, p.rand());
    const [low, high] = under.height;
    spots.push({
      kind, x: p.x, z: p.z, turn: p.rand() * Math.PI * 2,
      height: (TREE_KINDS[kind]?.height ?? 2) * (low + p.rand() * (high - low)), tint: p.rand(), far: false,
    });
  }
  return spots;
}


export function rockSpots(): RockSpot[] {
  const rand = mulberry32(SEED_ROCKS);
  const rocks: RockSpot[] = [];
  const add = (x: number, z: number, size: number, flat = 1) =>
    rocks.push({ kind: Math.floor(rand() * 3) as RockKind, x, z, size, turn: rand() * Math.PI * 2, tilt: (rand() - 0.5) * 0.5, flat });
  // A few round the big tree, on the side away from the water (out: away from the pond, side: along the bank).
  const far = Math.hypot(BIG_TREE.x, BIG_TREE.z) || 1;
  const out = { x: BIG_TREE.x / far, z: BIG_TREE.z / far };
  const near = (a: number, b: number, size: number) =>
    add(BIG_TREE.x + out.x * a - out.z * b, BIG_TREE.z + out.z * a + out.x * b, size);
  near(2.4, 3.2, 1.25);
  near(3.8, 1.2, 0.7);
  near(1.0, -4.6, 0.55);
  near(-1.2, -3.8, 0.9);
  // Scattered in the meadow (low ones only near the camera's path), none in the pond.
  for (let n = 0; n < 80 && rocks.length < 16; n++) {
    const a = rand() * Math.PI * 2;
    const r = 7 + rand() * 26;
    const inRing = r > CAMERA_RING.inner && r < CAMERA_RING.outer;
    const size = inRing ? 0.25 + rand() * 0.3 : 0.4 + rand() * 0.8;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (pondReach(x, z) < 1.35) continue;
    add(x, z, size);
  }
  // Bigger ones in the forest.
  for (let n = 0; n < 80 && rocks.length < 38; n++) {
    const a = rand() * Math.PI * 2;
    const r = 36 + rand() * 70;
    add(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rand() * 1.8);
  }
  // Boulders among the trees where people can reach them, clear of trunks.
  const boulders = world.rocks.forest;
  const trunks = treeSpots().filter((t) => !TREE_KINDS[t.kind]?.bush && !t.far);
  const clear = (x: number, z: number, size: number) =>
    !trunks.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (size * 0.55 + 0.6) ** 2) &&
    !rocks.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < ((o.size + size) * 0.5 + 0.5) ** 2);
  for (let n = 0, placed = 0; n < boulders.count * 20 && placed < boulders.count; n++) {
    const x = (rand() * 2 - 1) * (WORLD_HALF + 14);
    const z = (rand() * 2 - 1) * (WORLD_HALF + 14);
    const size = boulders.size[0] + (boulders.size[1] - boulders.size[0]) * rand() ** 1.5;
    const flat = 0.65 + rand() * 0.35;
    if (forestAt(x, z) < 0.6) continue;
    if (!clear(x, z, size)) continue;
    add(x, z, size, flat);
    placed++;
  }
  // Rocks of all sizes among the trees, some in little groups, a few out at the forest's edge.
  const stones = world.rocks.stones;
  const srand0 = mulberry32(SEED_STONES);
  const addStone = (x: number, z: number, size: number) =>
    rocks.push({ kind: Math.floor(srand0() * 3) as RockKind, x, z, size, turn: srand0() * Math.PI * 2, tilt: (srand0() - 0.5) * 0.6, flat: 0.55 + srand0() * 0.4 });
  for (let n = 0, placed = 0; n < stones.count * 20 && placed < stones.count; n++) {
    const x = (srand0() * 2 - 1) * (WORLD_HALF + 14);
    const z = (srand0() * 2 - 1) * (WORLD_HALF + 14);
    const size = stones.size[0] + (stones.size[1] - stones.size[0]) * srand0() ** 2;
    if (forestAt(x, z) < 0.3 || pondReach(x, z) < 1.4 || !clear(x, z, size)) continue;
    addStone(x, z, size);
    placed++;
    // Now and then a smaller one or two beside it.
    for (let k = 0; k < 2; k++) {
      if (srand0() > 0.35) continue;
      const a = srand0() * Math.PI * 2;
      const d = size * (0.7 + srand0() * 0.6);
      const small = size * (0.35 + srand0() * 0.35);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      if (small >= stones.size[0] * 0.7 && clear(sx, sz, small)) addStone(sx, sz, small);
    }
  }
  // Flat stones along the pond's edge, some half in the water.
  const shore = world.rocks.shore;
  const srand = mulberry32(shore.seed);
  for (let n = 0; n < shore.count; n++) {
    const a = srand() * Math.PI * 2;
    const reach = 0.96 + srand() * 0.16;
    const edge = pondEdge(a);
    const size = shore.size[0] + (shore.size[1] - shore.size[0]) * srand() ** 1.6;
    const x = POND.x + Math.cos(a) * edge * reach;
    const z = POND.z + Math.sin(a) * edge * reach;
    rocks.push({ kind: Math.floor(srand() * 3) as RockKind, x, z, size, turn: srand() * Math.PI * 2, tilt: (srand() - 0.5) * 0.3, flat: 0.45 + srand() * 0.35 });
  }
  return rocks;
}

/** A fallen tree on the forest floor: its middle, which way it lies, how long and how thick (metres). */
export interface LogSpot { x: number; z: number; turn: number; length: number; thick: number; moss: number }

/** The two ends of a log, on the ground (x, z). */
export function logEnds(l: LogSpot): { ax: number; az: number; bx: number; bz: number } {
  const dx = (Math.cos(l.turn) * l.length) / 2;
  const dz = (Math.sin(l.turn) * l.length) / 2;
  return { ax: l.x - dx, az: l.z - dz, bx: l.x + dx, bz: l.z + dz };
}

/** Where a log lies on the ground: the middle of the wood at each end, and how thick it is there (radius). */
export interface LogPose { ax: number; ay: number; az: number; bx: number; by: number; bz: number; ra: number; rb: number }

/** A log resting on the ground, sunk in a little, the thick end (a) where it broke from its stump. */
export function logPose(l: LogSpot, groundAt: (x: number, z: number) => number): LogPose {
  const { ax, az, bx, bz } = logEnds(l);
  const ra = (l.thick / 2) * 1.08;
  const rb = (l.thick / 2) * 0.84;
  let ay = groundAt(ax, az) + ra * 0.62;
  let by = groundAt(bx, bz) + rb * 0.62;
  // Raised if the ground along it is higher than a straight line between the ends.
  let lift = 0;
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    const under = groundAt(ax + (bx - ax) * t, az + (bz - az) * t) + (ra + (rb - ra) * t) * 0.5;
    lift = Math.max(lift, under - (ay + (by - ay) * t));
  }
  ay += lift;
  by += lift;
  return { ax, ay, az, bx, by, bz, ra, rb };
}

/** How far x, z is from the line between two points. */
function fromLine(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const t = Math.min(1, Math.max(0, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)));
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
}

/** Fallen logs in the forest, where people can reach them, clear of trunks, rocks and each other. */
export function logSpots(): LogSpot[] {
  const f = world.logs;
  const rand = mulberry32(SEED_LOGS);
  const trees = treeSpots().filter((t) => !t.far);
  const rocks = rockSpots();
  const logs: LogSpot[] = [];
  for (let n = 0; n < f.count * 40 && logs.length < f.count; n++) {
    const x = (rand() * 2 - 1) * (WORLD_HALF + 16);
    const z = (rand() * 2 - 1) * (WORLD_HALF + 16);
    const turn = rand() * Math.PI;
    const length = f.length[0] + rand() * (f.length[1] - f.length[0]);
    const thick = f.thick[0] + (f.thick[1] - f.thick[0]) * rand() ** 1.3;
    const moss = rand();
    const log = { x, z, turn, length, thick, moss };
    const { ax, az, bx, bz } = logEnds(log);
    if (forestAt(ax, az) < 0.5 || forestAt(bx, bz) < 0.5 || forestAt(x, z) < 0.6) continue;
    if (pondReach(x, z) < 1.4) continue;
    const near = (px: number, pz: number, r: number) => fromLine(px, pz, ax, az, bx, bz) < r + thick / 2;
    if (trees.some((t) => near(t.x, t.z, TREE_KINDS[t.kind]?.bush ? 0.5 : Math.min(0.55, t.height * 0.028) + 0.35))) continue;
    if (rocks.some((r) => near(r.x, r.z, r.size * 0.5 + 0.3))) continue;
    if (logs.some((o) => Math.hypot(o.x - x, o.z - z) < (o.length + length) / 2 + 0.5)) continue;
    logs.push(log);
  }
  return logs;
}

/** A small thing lying on the ground: a stick (fallen twig or branch) or a pebble. size is its length or width in metres. */
export interface LitterSpot { x: number; z: number; turn: number; size: number; kind: number; tint: number }

/** Sticks on the forest floor, more under the trees and round fallen logs, where people can reach them. */
export function stickSpots(): LitterSpot[] {
  const f = world.sticks;
  const rand = mulberry32(SEED_STICKS);
  const trunks = treeSpots().filter((t) => !TREE_KINDS[t.kind]?.bush && !t.far);
  const out: LitterSpot[] = [];
  for (let n = 0; n < f.count * 12 && out.length < f.count; n++) {
    const x = (rand() * 2 - 1) * (WORLD_HALF + 16);
    const z = (rand() * 2 - 1) * (WORLD_HALF + 16);
    const forest = forestAt(x, z);
    if (rand() > forest * 0.9 + 0.04 || pondReach(x, z) < 1.3) continue;
    const size = f.length[0] + (f.length[1] - f.length[0]) * rand() ** 1.6;
    if (trunks.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 0.4)) continue;
    out.push({ x, z, turn: rand() * Math.PI * 2, size, kind: Math.floor(rand() * 3), tint: rand() });
  }
  return out;
}

/** Pebbles: on the forest floor, on bare ground and round the pond, a few in the meadow. */
export function pebbleSpots(): LitterSpot[] {
  const f = world.pebbles;
  const rand = mulberry32(SEED_PEBBLES);
  const out: LitterSpot[] = [];
  for (let n = 0; n < f.count * 12 && out.length < f.count; n++) {
    const x = (rand() * 2 - 1) * (WORLD_HALF + 16);
    const z = (rand() * 2 - 1) * (WORLD_HALF + 16);
    const reach = pondReach(x, z);
    // Not in the water, but thick along its edge.
    if (reach < 0.98) continue;
    const want = 0.06 + 0.6 * forestAt(x, z) + 0.7 * bareAt(x, z) + (reach < 1.2 ? 0.8 : 0);
    if (rand() > want) continue;
    const size = f.size[0] + (f.size[1] - f.size[0]) * rand() ** 2.2;
    out.push({ x, z, turn: rand() * Math.PI * 2, size, kind: Math.floor(rand() * 3), tint: rand() });
  }
  return out;
}

/** A fern: where, which way it's turned, how big (1 is fronds about a metre long), and its shade of green. */
export interface FernSpot { x: number; z: number; turn: number; size: number; tint: number; kind: number }

/**
 * Ferns on the forest floor, in patches: thick in some places, none in others, a few out into the edge of
 * the meadow, none right against a trunk or on bare ground (content/world.json, ferns).
 */
export function fernSpots(trees: readonly TreeSpot[], logs: readonly LogSpot[] = []): FernSpot[] {
  const f = world.ferns;
  const rand = mulberry32(SEED_FERNS);
  const patches = noise2(SEED_FERNS + 1);
  const reach = WORLD_HALF + f.beyond;
  const trunks = trees.filter((t) => !TREE_KINDS[t.kind]?.bush && Math.max(Math.abs(t.x), Math.abs(t.z)) < reach + 2);
  const spots: FernSpot[] = [];
  for (let n = 0; n < f.count * 8 && spots.length < f.count; n++) {
    const x = (rand() * 2 - 1) * reach;
    const z = (rand() * 2 - 1) * reach;
    const forest = forestAt(x, z);
    if (forest < 0.12) continue;
    const want = forest * smoothstep(-0.45, 0.3, patches(x / f.patch, z / f.patch));
    if (rand() > want || bareAt(x, z) > 0.55) continue;
    if (trunks.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 0.8)) continue;
    if (logs.some((l) => { const e = logEnds(l); return fromLine(x, z, e.ax, e.az, e.bx, e.bz) < l.thick / 2 + 0.15; })) continue;
    spots.push({ x, z, turn: rand() * Math.PI * 2, size: f.size[0] + rand() * (f.size[1] - f.size[0]), tint: rand(), kind: rand() < 0.5 ? 0 : 1 });
  }
  return spots;
}

/**
 * What a person can't walk through: tree trunks, the bigger rocks and fallen logs (small stones and bushes
 * are walked over or through). Only things inside the world, and only trees that are drawn.
 */
export function solidsFrom(trees: readonly TreeSpot[], rocks: readonly RockSpot[], logs: readonly LogSpot[] = []): Solid[] {
  const inWorld = (x: number, z: number) => Math.abs(x) < WORLD_HALF + 2 && Math.abs(z) < WORLD_HALF + 2;
  const out: Solid[] = [];
  for (const t of trees) {
    if (TREE_KINDS[t.kind]?.bush || !inWorld(t.x, t.z)) continue;
    out.push({ x: t.x, z: t.z, r: Math.min(0.55, t.height * 0.028) });
  }
  for (const r of rocks) {
    if (r.size < 0.35 || !inWorld(r.x, r.z)) continue;
    out.push({ x: r.x, z: r.z, r: r.size * 0.42 });
  }
  // A log is a row of circles along its length.
  for (const l of logs) {
    const { ax, az, bx, bz } = logEnds(l);
    const steps = Math.max(1, Math.round(l.length / 0.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      if (inWorld(x, z)) out.push({ x, z, r: l.thick / 2 + 0.04 });
    }
  }
  return out;
}
