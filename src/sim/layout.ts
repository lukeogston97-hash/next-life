// Where the trees, bushes and rocks are. Laid out from fixed seeds, so the same world comes out
// every time and nothing ever moves. New kinds of thing get a seed of their own.
import world from '../../content/world.json';
import { LAND_HALF, POND, WORLD_HALF, pondEdge, pondReach } from './land';
import type { Solid } from './walk';
import { mulberry32, noise2 } from './noise';

/** A kind of tree or bush, as named in content/world.json (trees.kinds). */
export type TreeKind = string;
export type RockKind = 0 | 1 | 2;

export interface TreeKindDef {
  preset: string;
  leaf: string;
  bark: string;
  leafTint: string;
  barkTint: string;
  seed: number;
  height: number;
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

export function treeSpots(): TreeSpot[] {
  const spots: TreeSpot[] = [];
  // The big lone oak on the pond's bank.
  spots.push({ kind: 'oak-large', ...BIG_TREE, turn: 1.1, height: world.bigTree.height, tint: 0.5, far: false });
  const taken = [{ ...BIG_TREE }];
  const forest = scatter(
    SEED_TREES,
    170,
    9000,
    (x, z, r, rand) => {
      if (r > LAND_HALF - 6) return false;
      const edge = forestEdge(Math.atan2(z, x));
      if (r < edge) return false;
      // Thicker further in.
      return rand() < 0.55 + 0.45 * Math.min(1, (r - edge) / 30);
    },
    (r) => (r < 60 ? 7.5 : 8.5),
    taken,
  );
  const zones = world.trees.zones;
  for (const p of forest) {
    const r = Math.hypot(p.x, p.z);
    const far = r > 62;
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
      height: (TREE_KINDS[kind]?.height ?? 2) * (0.68 + p.rand() * 0.64), tint: p.rand(), far: r > 62,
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

/**
 * What a person can't walk through: tree trunks and the bigger rocks (small stones and bushes
 * are walked over or through). Only things inside the world, and only trees that are drawn.
 */
export function solidsFrom(trees: readonly TreeSpot[], rocks: readonly RockSpot[]): Solid[] {
  const inWorld = (x: number, z: number) => Math.abs(x) < WORLD_HALF + 2 && Math.abs(z) < WORLD_HALF + 2;
  const out: Solid[] = [];
  for (const t of trees) {
    if (TREE_KINDS[t.kind]?.bush || !inWorld(t.x, t.z)) continue;
    out.push({ x: t.x, z: t.z, r: t.height * 0.028 });
  }
  for (const r of rocks) {
    if (r.size < 0.35 || !inWorld(r.x, r.z)) continue;
    out.push({ x: r.x, z: r.z, r: r.size * 0.42 });
  }
  return out;
}
