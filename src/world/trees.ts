// Trees and bushes: shapes grown by EZ-Tree (src/world/vendor/ez-tree) from the kinds in
// content/world.json, drawn as instances with our own bark and leaf materials. Leaves sway in the wind
// and glow a little against the sun.
//
// A dense forest is a lot to draw, so each kind is drawn three ways: its full shape for trees near you,
// a simpler one (fewer, bigger leaves on fewer branches) a little further off, and beyond that a picture
// of the tree turned to face you (baked when the world is made). Trees move between them as you do.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const { cameraPosition, clamp, dot, instancedBufferAttribute, mx_noise_float, normalMap, normalize, positionGeometry, positionLocal, positionWorld, pow, sin, texture, time, uv, vec2, vec3 } = T;
import { heightAt } from '../sim/land';
import { mulberry32 } from '../sim/noise';
import type { SkyUniforms } from './sky';
import { TREE_KINDS, type TreeKind, type TreeKindDef, type TreeSpot } from '../sim/layout';
// @ts-ignore: plain JavaScript, kept as it came (see the folder's LICENSE).
import { Tree } from './vendor/ez-tree/tree.js';
// @ts-ignore: plain JavaScript.
import { loadPreset } from './vendor/ez-tree/presets/index.js';

export interface BarkTextures {
  color: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
}

/** Textures by name, as the kinds in content/world.json ask for them. */
export interface TreeTextures {
  bark: Record<string, BarkTextures>;
  leaves: Record<string, THREE.Texture>;
}

type Kind = TreeKindDef;
type Options = Record<string, unknown>;

/** Copies settings into EZ-Tree's options, keeping whatever isn't named (content/world.json tune, simple). */
function merge(into: Options, from: Options | undefined): void {
  if (!from) return;
  for (const [k, v] of Object.entries(from)) {
    if (k === '_help') continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && into[k] && typeof into[k] === 'object') merge(into[k] as Options, v as Options);
    else into[k] = v;
  }
}

/** The simpler shape for far trees, where a kind doesn't say: fewer branches and bigger leaves. */
function simplify(o: Options): void {
  const b = o.branch as Record<string, Record<string, number> & { levels?: number }>;
  const leaves = o.leaves as Record<string, number>;
  const evergreen = o.type === 'evergreen';
  for (const l of ['1', '2', '3']) {
    b.sections[l] = Math.max(2, Math.round(b.sections[l] * 0.45));
    b.segments[l] = Math.max(3, Math.round(b.segments[l] * 0.6));
  }
  b.sections['0'] = Math.max(4, Math.round(b.sections['0'] * 0.6));
  b.segments['0'] = Math.max(5, Math.round(b.segments['0'] * 0.75));
  if (evergreen) {
    b.children['0'] = Math.round(b.children['0'] * 0.55);
    leaves.count = Math.max(4, Math.round(leaves.count * 0.55));
    leaves.size *= 1.35;
  } else {
    leaves.count = Math.max(3, Math.round(leaves.count * 0.5));
    leaves.size *= 1.4;
  }
}

/** Grows one tree shape (full, or simple for trees away from you) and returns its geometry, scaled so it
 *  stands 1 m tall with its base at 0. */
export function growTree(kind: Kind, simple: boolean): { branches: THREE.BufferGeometry; leaves: THREE.BufferGeometry; scale: { x: number; y: number } } {
  const tree = new Tree();
  const opts = loadPreset(kind.preset) as Options;
  opts.seed = kind.seed;
  merge(opts, kind.tune as Options | undefined);
  if (simple) {
    if (kind.simple) merge(opts, kind.simple as Options);
    else simplify(opts);
  }
  tree.loadFromJson(opts);
  const branches: THREE.BufferGeometry = tree.branchesMesh.geometry;
  const leaves: THREE.BufferGeometry = tree.leavesMesh.geometry;
  branches.computeBoundingBox();
  leaves.computeBoundingBox();
  const box = new THREE.Box3().union(branches.boundingBox!).union(leaves.boundingBox!);
  const s = 1 / Math.max(0.001, box.max.y - box.min.y);
  for (const g of [branches, leaves]) {
    g.translate(0, -box.min.y, 0);
    g.scale(s, s, s);
    g.computeBoundingSphere();
  }
  return { branches, leaves, scale: tree.options.bark.textureScale };
}

function barkMaterial(tex: TreeTextures, kind: Kind, uvScale: { x: number; y: number }): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const bark = tex.bark[kind.bark] ?? tex.bark.oak;
  const st = uv().mul(vec2(uvScale.x, 1 / uvScale.y));
  mat.colorNode = texture(bark.color, st).rgb.mul(new THREE.Color(kind.barkTint).multiplyScalar(kind.barkLight ?? 1));
  mat.normalNode = normalMap(texture(bark.normal, st));
  const orm = texture(bark.orm, st);
  mat.roughnessNode = orm.g.mul(0.2).add(0.78);
  mat.aoNode = orm.r;
  return mat;
}

function leafMaterial(tex: TreeTextures, kind: Kind, sky: SkyUniforms): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75, metalness: 0, alphaTest: 0.5 });
  const leaf = texture(tex.leaves[kind.leaf] ?? tex.leaves.oak, uv());
  const col = leaf.rgb.mul(new THREE.Color(kind.leafTint).multiplyScalar(kind.leafLight ?? 1));
  mat.colorNode = col;
  mat.opacityNode = leaf.a;
  // Sway: slow gusts across the forest, a quicker flutter at each leaf's tip.
  const p = positionLocal;
  const gust = mx_noise_float(p.xz.mul(0.04).add(vec2(time.mul(0.18), time.mul(0.11)))).mul(0.5).add(0.5);
  const phase = dot(p, vec3(0.9, 0.7, 1.1));
  const tipMove = uv().y.mul(gust.mul(0.09).add(0.025));
  const sway = vec3(sin(time.mul(1.7).add(phase)), sin(time.mul(1.3).add(phase.mul(1.7))).mul(0.4), sin(time.mul(1.5).add(phase.mul(0.6))));
  mat.positionNode = p.add(sway.mul(tipMove));
  // Light through the leaves when looking towards the sun.
  const view = normalize(positionWorld.sub(cameraPosition));
  const through = pow(clamp(dot(view, normalize(sky.sunDir)), 0.0, 1.0), 3.0).mul(0.22);
  mat.emissiveNode = sky.sunLight.mul(col).mul(through);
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
  /** Trees closer than this get their simpler shape, as many as fit in middleTriangles; the rest are pictures. */
  middle: number;
  middleTriangles: number;
  /** Whether trees with their simpler shape cast shadows (those with their full shape always do). */
  middleShadows: boolean;
  /** Height in pixels of each kind's picture. */
  pictureSize: number;
  /** For checks: every tree full ('near'), simple ('middle') or a picture ('far'). */
  force?: 'near' | 'middle' | 'far';
}

/** The sky's light on everything (SkyLighting.ambient): a colour uniform. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ambient = any;

/** A pair of instanced meshes (bark and leaves) sharing one list of trees. */
class Pair {
  readonly bark: THREE.InstancedMesh;
  readonly leaves: THREE.InstancedMesh;
  constructor(shape: ReturnType<typeof growTree>, bark: THREE.Material, leaves: THREE.Material, size: number, group: THREE.Group, shadows: boolean) {
    this.bark = new THREE.InstancedMesh(shape.branches, bark, Math.max(1, size));
    this.leaves = new THREE.InstancedMesh(shape.leaves, leaves, Math.max(1, size));
    for (const mesh of [this.bark, this.leaves]) {
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.count = 0;
      group.add(mesh);
    }
  }
  set(i: number, m: THREE.Matrix4, c: THREE.Color): void {
    this.bark.setMatrixAt(i, m);
    this.leaves.setMatrixAt(i, m);
    this.leaves.setColorAt(i, c);
  }
  done(count: number): void {
    for (const mesh of [this.bark, this.leaves]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.visible = count > 0;
    }
  }
}

/**
 * A picture of a kind of tree, seen from the side, drawn once when the world is made. Far trees are
 * drawn as this picture, turned to face you: two triangles instead of thousands. Lit by a light from
 * the front and above, so the picture keeps the crown's shading; the game's own sun and sky are added
 * when it's drawn.
 */
function bakePicture(renderer: THREE.WebGPURenderer, shape: ReturnType<typeof growTree>, bark: THREE.MeshStandardNodeMaterial, leaves: THREE.MeshStandardNodeMaterial, height: number): { texture: THREE.Texture; width: number } {
  // Wide enough for the tree turned any way.
  let half = 0.05;
  for (const g of [shape.branches, shape.leaves]) {
    const b = g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!);
    half = Math.max(half, -b.min.x, b.max.x, -b.min.z, b.max.z);
  }
  const width = half * 2;
  const target = new THREE.RenderTarget(Math.max(32, Math.round((height * width) / 4) * 4), height, {
    type: THREE.UnsignedByteType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  // Plain copies of the tree's colours, without the sway.
  const plainBark = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  plainBark.colorNode = bark.colorNode;
  const plainLeaves = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0, alphaTest: 0.5 });
  plainLeaves.colorNode = leaves.colorNode;
  plainLeaves.opacityNode = leaves.opacityNode;
  scene.add(new THREE.Mesh(shape.branches, plainBark), new THREE.Mesh(shape.leaves, plainLeaves));
  // About the colours themselves where lit from the front, a little darker deeper in.
  scene.add(new THREE.AmbientLight(0xffffff, Math.PI * 0.62));
  const light = new THREE.DirectionalLight(0xffffff, Math.PI * 0.45);
  light.position.set(0.3, 0.8, 1);
  scene.add(light);
  const camera = new THREE.OrthographicCamera(-half, half, 1.01, -0.01, 0.1, 10);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);
  const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setRenderTarget(target);
  // Clear to the leaves' own dark green, so edges don't go dark as the picture gets smaller.
  renderer.setClearColor(new THREE.Color(0.035, 0.05, 0.02), 0);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.colour, before.alpha);
  plainBark.dispose();
  plainLeaves.dispose();
  return { texture: target.texture, width };
}

/** All the far trees of one kind, each a picture turned to face the camera. */
class Pictures {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly size: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  constructor(baked: { texture: THREE.Texture; width: number }, count: number, sky: SkyUniforms, ambient: Ambient, group: THREE.Group) {
    const n = Math.max(1, count);
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.index = plane.index;
    this.geometry.setAttribute('position', plane.getAttribute('position'));
    this.geometry.setAttribute('uv', plane.getAttribute('uv'));
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.size = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('at', this.at);
    this.geometry.setAttribute('size', this.size);
    this.geometry.setAttribute('tint', this.tint);
    this.geometry.instanceCount = 0;

    const mat = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.5 });
    const at = instancedBufferAttribute(this.at);
    const size = instancedBufferAttribute(this.size);
    // Turned about its trunk to face the camera (or the sun, when drawing shadows).
    const facing = normalize(cameraPosition.sub(at).mul(vec3(1, 0, 1)).add(vec3(0.0001, 0, 0)));
    const right = vec3(facing.z, 0, facing.x.negate());
    mat.positionNode = at.add(right.mul(positionGeometry.x.mul(size.x))).add(vec3(0, positionGeometry.y.mul(size.y), 0));
    // Half are drawn mirrored, so they don't all look the same. (Pictures drawn by the game come out
    // with their first row at the top, the other way up from the plane's coordinates.)
    const picture = texture(baked.texture, vec2(uv().x.sub(0.5).mul(size.z).add(0.5), uv().y.oneMinus()));
    mat.opacityNode = picture.a;
    // The sun on the side towards you, and the sky's light, as a tree is lit (see sky.ts). Much of a
    // real crown is in its own shade, so the sun counts for less than on a flat surface.
    const towards = normalize(facing.add(vec3(0, 0.35, 0)));
    const sun = sky.sunLight.mul(clamp(dot(towards, normalize(sky.sunDir)), 0.0, 1.0).mul(0.3).add(0.05));
    mat.colorNode = picture.rgb.mul(instancedBufferAttribute(this.tint)).mul(sun.add(ambient.mul(0.8))).mul(1 / Math.PI);
    this.mesh = new THREE.Mesh(this.geometry, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    group.add(this.mesh);
  }
  set(i: number, x: number, y: number, z: number, width: number, height: number, flip: boolean, c: THREE.Color): void {
    this.at.setXYZ(i, x, y, z);
    this.size.setXYZ(i, width, height, flip ? -1 : 1);
    this.tint.setXYZ(i, c.r, c.g, c.b);
  }
  done(count: number): void {
    this.geometry.instanceCount = count;
    this.at.needsUpdate = true;
    this.size.needsUpdate = true;
    this.tint.needsUpdate = true;
    this.mesh.visible = count > 0;
  }
}

/** The trees and bushes, and which of the spots are drawn on this quality setting. */
export function makeTrees(
  spots: readonly TreeSpot[],
  tex: TreeTextures,
  sky: SkyUniforms,
  ambient: Ambient,
  renderer: THREE.WebGPURenderer,
  opts: TreeOptions,
): Trees {
  const group = new THREE.Group();
  group.name = 'trees';
  // Fewer far trees on lower settings: keep a steady share, picked the same way every time.
  const pickRand = mulberry32(90_210);
  const shown = spots.filter((s) => !s.far || pickRand() < opts.farShare);

  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const pos = new THREE.Vector3();
  // Each tree's place, size and leaf colour, worked out once.
  const placed = shown.map((s, i) => {
    q.setFromAxisAngle(up, s.turn);
    pos.set(s.x, heightAt(s.x, s.z) - 0.12, s.z);
    const matrix = new THREE.Matrix4().compose(pos, q, scale.set(s.height, s.height, s.height));
    const tint = new THREE.Color(0.88 + s.tint * 0.2, 0.9 + s.tint * 0.12, 0.78 + (1 - s.tint) * 0.2);
    return { spot: s, matrix, tint, y: pos.y, flip: i % 2 === 0 };
  });

  interface KindMeshes {
    near: Pair;
    middle: Pair;
    far: Pictures;
    width: number;
    /** Triangles in one tree's full and simpler shapes. */
    fullTriangles: number;
    simpleTriangles: number;
    trees: typeof placed;
  }
  const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  const kinds = new Map<TreeKind, KindMeshes>();
  for (const [name, def] of Object.entries(TREE_KINDS)) {
    const trees = placed.filter((p) => p.spot.kind === name);
    if (trees.length === 0) continue;
    const full = growTree(def, false);
    const simple = growTree(def, true);
    const bark = barkMaterial(tex, def, full.scale);
    const leaves = leafMaterial(tex, def, sky);
    const picture = bakePicture(renderer, full, bark, leaves, opts.pictureSize);
    kinds.set(name, {
      near: new Pair(full, bark, leaves, trees.length, group, true),
      middle: new Pair(simple, bark, leaves, trees.length, group, opts.middleShadows),
      far: new Pictures(picture, trees.length, sky, ambient, group),
      width: picture.width,
      fullTriangles: triangles(full.branches) + triangles(full.leaves),
      simpleTriangles: triangles(simple.branches) + triangles(simple.leaves),
      trees,
    });
  }
  const all = [...kinds.values()].flatMap((k) => k.trees.map((t) => ({ t, k, d2: 0 })));

  // Which trees get which, nearest first: full shapes near the camera, simpler ones further, pictures
  // beyond, keeping to the triangle budgets however thick the forest is. Re-sorted only when the camera
  // has moved a couple of metres, so most frames cost nothing.
  const last = new THREE.Vector3(1e9, 0, 0);
  const sort = (camera: THREE.Vector3) => {
    const near = opts.detail * opts.detail;
    const middle = opts.middle * opts.middle;
    for (const e of all) e.d2 = (e.t.spot.x - camera.x) ** 2 + (e.t.spot.z - camera.z) ** 2;
    all.sort((a, b) => a.d2 - b.d2);
    let nearLeft = opts.nearTriangles;
    let middleLeft = opts.middleTriangles;
    const used = new Map<KindMeshes, { n: number; m: number; f: number }>();
    for (const k of kinds.values()) used.set(k, { n: 0, m: 0, f: 0 });
    for (const { t, k, d2 } of all) {
      const u = used.get(k)!;
      let band = opts.force;
      if (!band) {
        if (d2 < near && k.fullTriangles <= nearLeft) {
          band = 'near';
          nearLeft -= k.fullTriangles;
        } else if (d2 < middle && k.simpleTriangles <= middleLeft) {
          band = 'middle';
          middleLeft -= k.simpleTriangles;
        } else band = 'far';
      }
      if (band === 'near') k.near.set(u.n++, t.matrix, t.tint);
      else if (band === 'middle') k.middle.set(u.m++, t.matrix, t.tint);
      else k.far.set(u.f++, t.spot.x, t.y, t.spot.z, k.width * t.spot.height, t.spot.height, t.flip, t.tint);
    }
    for (const [k, u] of used) {
      k.near.done(u.n);
      k.middle.done(u.m);
      k.far.done(u.f);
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
