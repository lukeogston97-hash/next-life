// Trees and bushes in Next Life's bright, stylised look (Luke, 8 Dec 2026): chunky shapes made here in
// code from the kinds in content/world.json, coloured in the shapes themselves (no textures) and drawn as
// instances. Pines and firs are stacked cones; oaks, ash and birch a trunk under a crown of soft balls that
// shade together like one big ball; bushes are a few balls on the ground. Crowns sway in the wind.
//
// Each kind has two shapes: its full shape near you and a simpler one further off. Trees swap between
// them as you move, nearest first and within the triangle budget (src/world/quality.ts), so a thicker
// forest never costs more to draw.
import * as THREE from 'three/webgpu';
import { T } from './tsl';
import { heightAt } from '../sim/land';
import { mulberry32 } from '../sim/noise';
import { TREE_KINDS, type TreeKind, type TreeKindDef, type TreeSpot } from '../sim/layout';
import { LOOK, ShapeBuilder, between, colour, ease, lumpyBall, place } from './shapes';

const { attribute, mx_noise_float, positionLocal, sin, time, vec2, vec3 } = T;

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** A kind's shape, standing 1 high (each tree is scaled by its height). simple: the far shape. */
export function growTree(kind: TreeKindDef, simple: boolean): THREE.BufferGeometry {
  const b = new ShapeBuilder();
  const rand = mulberry32(kind.seed * 7_919 + 3);
  if (kind.shape === 'cone') growCone(b, kind, simple, rand);
  else if (kind.shape === 'bush') growBush(b, kind, simple, rand);
  else growRound(b, kind, simple, rand);
  return b.build(1);
}

/** A trunk from the ground up to top, slightly narrower at the top, with dark marks if the kind has them. */
function trunk(b: ShapeBuilder, kind: TreeKindDef, top: number, radius: number, simple: boolean): void {
  const marks = kind.marks ? colour(kind.marks) : null;
  const geo = new THREE.CylinderGeometry(radius * 0.62, radius, top + 0.04, simple ? 5 : 8, marks && !simple ? 14 : 2, true);
  const bark = colour(kind.trunk ?? LOOK.bark);
  b.add(geo, place(0, top / 2 - 0.02, 0), (p, _n, c) => {
    // A little darker at the foot, where it meets the ground.
    c.copy(bark).multiplyScalar(0.78 + 0.3 * ease(0, top, p.y));
    if (marks && Math.sin(p.y * 61 + Math.atan2(p.z, p.x) * 2.0) * Math.sin(p.y * 23 + 1.3) > 0.42) c.copy(marks);
  }, { sway: (p) => p.y * p.y * 0.6 });
  geo.dispose();
}

/** Pines and firs: cones stacked up the trunk, each a little smaller, lighter towards the top. */
function growCone(b: ShapeBuilder, kind: TreeKindDef, simple: boolean, rand: () => number): void {
  const tiers = simple ? Math.max(2, (kind.tiers ?? 4) - 1) : kind.tiers ?? 4;
  const sides = simple ? 6 : 12;
  const start = kind.crownStart ?? 0.3;
  const span = 1 - start;
  const tierH = span * (1.75 / (tiers + 0.75));
  const dark = colour(kind.leaves[0]);
  const light = colour(kind.leaves[1]);
  trunk(b, kind, start + tierH * 0.6, Math.max(0.018, kind.width * 0.1), simple);
  for (let i = 0; i < tiers; i++) {
    const f = tiers === 1 ? 0 : i / (tiers - 1);
    const base = start + f * (span - tierH);
    const r = kind.width * (1 - 0.68 * f) * (0.93 + rand() * 0.14);
    const geo = new THREE.ConeGeometry(r, tierH, sides, 1, false);
    const m = place((rand() - 0.5) * 0.01, base + tierH / 2, (rand() - 0.5) * 0.01, (rand() - 0.5) * 0.07, rand() * Math.PI * 2, (rand() - 0.5) * 0.07);
    b.add(geo, m, (p, n, c) => {
      if (n.y < -0.6) {
        // Underneath: in shade.
        c.copy(dark).multiplyScalar(0.5);
        return;
      }
      const up = ease(base, base + tierH, p.y);
      c.copy(dark).lerp(light, Math.min(1, 0.12 + 0.5 * up + 0.35 * f));
      // The rim of each tier is a touch darker, so the layers read.
      c.multiplyScalar(0.84 + 0.16 * ease(0, 0.25, up));
    }, {
      sway: (p) => p.y * p.y,
      // Faces lean up a little, for softer shading.
      bend: (_p, n) => {
        if (n.y > -0.6) n.y += 0.3;
        n.normalize();
      },
    });
    geo.dispose();
  }
}

interface Ball {
  at: THREE.Vector3;
  r: number;
  shade: number;
}

/** Balls packed in a crown: one in the middle, the rest round it, a little more up top than below. */
function crownBalls(count: number, centre: THREE.Vector3, rx: number, ry: number, rand: () => number): Ball[] {
  const balls: Ball[] = [{ at: centre.clone().add(new THREE.Vector3(0, ry * 0.12, 0)), r: Math.min(rx, ry) * 0.86, shade: 1 }];
  const turn = rand() * Math.PI * 2;
  for (let k = 1; k < count; k++) {
    const a = turn + k * GOLDEN * 2.1 + rand() * 0.5;
    const e = -0.3 + rand() * 0.95;
    const out = 0.52 + rand() * 0.18;
    balls.push({
      at: centre.clone().add(new THREE.Vector3(Math.cos(a) * Math.cos(e) * rx * out, Math.sin(e) * ry * 0.72, Math.sin(a) * Math.cos(e) * rx * out)),
      r: (0.46 + rand() * 0.16) * Math.min(rx, ry * 1.2),
      shade: 0.92 + rand() * 0.16,
    });
  }
  return balls;
}

/** Paints a crown so all its balls shade together like one big soft ball: darker inside and below. */
function addCrown(b: ShapeBuilder, balls: Ball[], centre: THREE.Vector3, rx: number, ry: number, dark: THREE.Color, light: THREE.Color, detail: number, seed: number, sway: number): void {
  const rel = new THREE.Vector3();
  const out = new THREE.Vector3();
  balls.forEach((ball, i) => {
    const geo = lumpyBall(detail, seed + i * 13);
    const stretch = ry > rx ? Math.min(1.5, Math.sqrt(ry / rx)) : 1;
    const m = place(ball.at.x, ball.at.y, ball.at.z, 0, i * 1.9, 0, ball.r * 2, ball.r * 2 * stretch, ball.r * 2);
    b.add(geo, m, (p, n, c) => {
      rel.subVectors(p, centre).set(rel.x / rx, rel.y / ry, rel.z / rx);
      const outward = ease(0.35, 1.05, rel.length());
      const high = ease(-1, 1, rel.y);
      c.copy(dark).lerp(light, Math.min(1, 0.08 + 0.52 * high + 0.3 * Math.max(0, n.y)));
      c.multiplyScalar((0.7 + 0.3 * outward) * ball.shade);
    }, {
      sway: (p) => p.y * p.y * sway,
      bend: (p, n) => {
        out.subVectors(p, centre).set(out.x / rx, out.y / ry, out.z / rx).normalize();
        n.multiplyScalar(0.42).addScaledVector(out, 0.58).normalize();
      },
    });
    geo.dispose();
  });
}

/** Oaks, ash and birch: a trunk with a few branches up into a crown of soft balls. */
function growRound(b: ShapeBuilder, kind: TreeKindDef, simple: boolean, rand: () => number): void {
  const start = kind.crownStart ?? 0.35;
  const rx = kind.width;
  const ry = (1 - start) * 0.5;
  const centre = new THREE.Vector3(0, start + ry, 0);
  const radius = Math.max(0.016, rx * 0.09);
  trunk(b, kind, centre.y, radius, simple);
  const balls = crownBalls(simple ? 3 : kind.blobs ?? 6, centre, rx, ry, rand);
  if (!simple) {
    // Branches from the top of the trunk out into the crown, seen from underneath.
    const bark = colour(kind.trunk ?? LOOK.bark);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rand();
      const from = new THREE.Vector3(0, start + ry * 0.1, 0);
      const to = new THREE.Vector3(Math.cos(a) * rx * 0.55, start + ry * (0.75 + rand() * 0.4), Math.sin(a) * rx * 0.55);
      const geo = new THREE.CylinderGeometry(radius * 0.32, radius * 0.55, 1, 6, 1, true);
      b.add(geo, between(from, to), (_p, _n, c) => c.copy(bark).multiplyScalar(0.9), { sway: (p) => p.y * p.y * 0.8 });
      geo.dispose();
    }
  }
  addCrown(b, balls, centre, rx, ry, colour(kind.leaves[0]), colour(kind.leaves[1]), simple ? 0 : kind.detail ?? 1, kind.seed, 1);
}

/** Bushes: a few soft balls on the ground, some with small flowers. */
function growBush(b: ShapeBuilder, kind: TreeKindDef, simple: boolean, rand: () => number): void {
  const rx = kind.width;
  const ry = 0.5;
  const centre = new THREE.Vector3(0, 0.46, 0);
  const balls = crownBalls(simple ? 2 : kind.blobs ?? 4, centre, rx, ry, rand).map((ball) => {
    // Keep them down on the ground.
    ball.at.y = Math.max(ball.at.y, ball.r * 0.6);
    return ball;
  });
  addCrown(b, balls, centre, rx, ry, colour(kind.leaves[0]), colour(kind.leaves[1]), simple ? 0 : kind.detail ?? 1, kind.seed, 0.35);
  if (simple || !kind.flowers) return;
  const petal = colour(kind.flowers);
  const middle = colour('#ffd84a');
  const dot = new THREE.IcosahedronGeometry(0.5, 0);
  for (let k = 0; k < 14; k++) {
    const ball = balls[k % balls.length];
    const a = rand() * Math.PI * 2;
    const e = 0.15 + rand() * 1.1;
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const at = ball.at.clone().addScaledVector(dir, ball.r * 0.97);
    const size = 0.05 + rand() * 0.025;
    b.add(dot, place(at.x, at.y, at.z, rand(), rand(), rand(), size), (p, _n, c) => {
      c.copy(p.distanceTo(at) < size * 0.3 ? middle : petal);
    }, { sway: (p) => p.y * p.y * 0.35 });
  }
  dot.dispose();
}

/** One material for every tree: colours from the shapes, a tint per tree, and the wind. */
function treeMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  // Here positionLocal is already where the tree stands in the world, in metres.
  const p = positionLocal;
  const sway = attribute('sway', 'float');
  // Slow gusts across the forest, and a gentle rock back and forth.
  const gust = mx_noise_float(p.xz.mul(0.03).add(vec2(time.mul(0.15), time.mul(0.09)))).mul(0.5).add(0.5);
  const phase = p.x.mul(0.06).add(p.z.mul(0.045));
  const move = vec3(sin(time.mul(1.1).add(phase)), 0.0, sin(time.mul(0.87).add(phase.mul(1.4))).mul(0.6));
  mat.positionNode = p.add(move.mul(sway.mul(gust.mul(0.3).add(0.05))));
  return mat;
}

export interface Trees {
  group: THREE.Group;
  /** The trees drawn on this quality setting (some far ones are left out on lower settings). */
  shown: TreeSpot[];
  /** Swaps trees between their full and simpler shapes as the camera moves (cheap to call every frame). */
  update(camera: THREE.Vector3): void;
}

export interface TreeOptions {
  /** Share of the far trees drawn (src/world/quality.ts). */
  farShare: number;
  /** Trees closer than this, in metres, get their full shape, as many as fit in nearTriangles (nearest first). */
  detail: number;
  nearTriangles: number;
  /** Whether trees with their simpler shape cast shadows (those with their full shape always do). */
  farShadows: boolean;
}

/** The trees and bushes, and which of the spots are drawn on this quality setting. */
export function makeTrees(spots: readonly TreeSpot[], opts: TreeOptions): Trees {
  const group = new THREE.Group();
  group.name = 'trees';
  // Fewer far trees on lower settings: keep a steady share, picked the same way every time.
  const pickRand = mulberry32(90_210);
  const shown = spots.filter((s) => !s.far || pickRand() < opts.farShare);
  const material = treeMaterial();

  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const pos = new THREE.Vector3();
  // Each tree's place, size and tint, worked out once.
  const placed = shown.map((s) => {
    q.setFromAxisAngle(up, s.turn);
    pos.set(s.x, heightAt(s.x, s.z) - 0.06, s.z);
    const matrix = new THREE.Matrix4().compose(pos, q, scale.setScalar(s.height));
    const v = s.tint;
    const tint = new THREE.Color(0.9 + v * 0.18, 0.94 + v * 0.1, 0.88 + (1 - v) * 0.16);
    return { spot: s, matrix, tint };
  });

  const triangles = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;
  const instances = (geo: THREE.BufferGeometry, count: number, shadows: boolean) => {
    const mesh = new THREE.InstancedMesh(geo, material, count);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    mesh.castShadow = shadows;
    // Crowns shade themselves softly in their own colours; shadows from the light map on them would
    // break the soft balls into hard, jagged patches.
    mesh.receiveShadow = false;
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  };
  interface KindMeshes { near: THREE.InstancedMesh; far: THREE.InstancedMesh; fullTriangles: number; trees: typeof placed }
  const kinds: KindMeshes[] = [];
  for (const [name, def] of Object.entries(TREE_KINDS) as [TreeKind, TreeKindDef][]) {
    const trees = placed.filter((p) => p.spot.kind === name);
    if (trees.length === 0) continue;
    const full = growTree(def, false);
    const simple = growTree(def, true);
    kinds.push({ near: instances(full, trees.length, true), far: instances(simple, trees.length, opts.farShadows), fullTriangles: triangles(full), trees });
  }
  const all = kinds.flatMap((k) => k.trees.map((t) => ({ t, k, d2: 0 })));

  // Nearest first: full shapes near the camera while the budget lasts, simpler ones for the rest.
  // Re-sorted only when the camera has moved a couple of metres, so most frames cost nothing.
  const last = new THREE.Vector3(1e9, 0, 0);
  const sort = (camera: THREE.Vector3) => {
    const near = opts.detail * opts.detail;
    for (const e of all) e.d2 = (e.t.spot.x - camera.x) ** 2 + (e.t.spot.z - camera.z) ** 2;
    all.sort((a, b) => a.d2 - b.d2);
    let left = opts.nearTriangles;
    const used = new Map<KindMeshes, { n: number; f: number }>(kinds.map((k) => [k, { n: 0, f: 0 }]));
    for (const { t, k, d2 } of all) {
      const u = used.get(k)!;
      if (d2 < near && k.fullTriangles <= left) {
        left -= k.fullTriangles;
        k.near.setMatrixAt(u.n, t.matrix);
        k.near.setColorAt(u.n++, t.tint);
      } else {
        k.far.setMatrixAt(u.f, t.matrix);
        k.far.setColorAt(u.f++, t.tint);
      }
    }
    for (const [k, u] of used) {
      for (const [mesh, n] of [[k.near, u.n], [k.far, u.f]] as const) {
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  };

  return {
    group,
    shown,
    update(camera) {
      if ((camera.x - last.x) ** 2 + (camera.z - last.z) ** 2 < 4) return;
      last.copy(camera);
      sort(camera);
    },
  };
}
