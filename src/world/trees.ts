// Trees and bushes: shapes grown by EZ-Tree (src/world/vendor/ez-tree), drawn as instances with
// our own bark and leaf materials. Leaves sway in the wind and glow a little against the sun.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const {cameraPosition, clamp, dot, mx_noise_float, normalMap, normalize, positionLocal, positionWorld, pow, sin, texture, time, uv, vec2, vec3 } = T;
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

/** Grows one tree shape and returns its geometry, scaled so it stands 1 m tall with its base at 0. */
function grow(kind: Kind): { branches: THREE.BufferGeometry; leaves: THREE.BufferGeometry; scale: { x: number; y: number } } {
  const tree = new Tree();
  const opts = loadPreset(kind.preset);
  opts.seed = kind.seed;
  if (kind.far) {
    opts.leaves.count = Math.max(4, Math.round(opts.leaves.count * 0.75));
    opts.leaves.size *= 1.35;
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
  mat.colorNode = texture(bark.color, st).rgb.mul(new THREE.Color(kind.barkTint));
  mat.normalNode = normalMap(texture(bark.normal, st));
  const orm = texture(bark.orm, st);
  mat.roughnessNode = orm.g.mul(0.2).add(0.78);
  mat.aoNode = orm.r;
  return mat;
}

function leafMaterial(tex: TreeTextures, kind: Kind, sky: SkyUniforms): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75, metalness: 0, alphaTest: 0.5 });
  const leaf = texture(tex.leaves[kind.leaf] ?? tex.leaves.oak, uv());
  const col = leaf.rgb.mul(new THREE.Color(kind.leafTint));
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

/** The trees and bushes, and which of the spots are drawn on this quality setting. */
export function makeTrees(spots: TreeSpot[], farShare: number, tex: TreeTextures, sky: SkyUniforms): { group: THREE.Group; shown: TreeSpot[] } {
  const group = new THREE.Group();
  group.name = 'trees';
  // Fewer far trees on lower settings: keep a steady share, picked the same way every time.
  const pickRand = mulberry32(90_210);
  const shown = spots.filter((s) => !s.far || pickRand() < farShare);
  const byKind = new Map<TreeKind, TreeSpot[]>();
  for (const s of shown) byKind.set(s.kind, [...(byKind.get(s.kind) ?? []), s]);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  for (const [kindName, list] of byKind) {
    const kind = TREE_KINDS[kindName];
    if (!kind) continue;
    const shape = grow(kind);
    const bark = new THREE.InstancedMesh(shape.branches, barkMaterial(tex, kind, shape.scale), list.length);
    const leaves = new THREE.InstancedMesh(shape.leaves, leafMaterial(tex, kind, sky), list.length);
    list.forEach((s, i) => {
      q.setFromAxisAngle(up, s.turn);
      const pos = new THREE.Vector3(s.x, heightAt(s.x, s.z) - 0.12, s.z);
      m.compose(pos, q, new THREE.Vector3(s.height, s.height, s.height));
      bark.setMatrixAt(i, m);
      leaves.setMatrixAt(i, m);
      // Each tree a slightly different green.
      c.setRGB(0.88 + s.tint * 0.2, 0.9 + s.tint * 0.12, 0.78 + (1 - s.tint) * 0.2);
      leaves.setColorAt(i, c);
    });
    for (const mesh of [bark, leaves]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return { group, shown };
}

