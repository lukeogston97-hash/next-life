// Small things on the ground: fallen sticks and pebbles (src/sim/layout.ts, stickSpots and pebbleSpots),
// in the bright, stylised look. A few shapes are made here and drawn as instances, only near the camera,
// where they can be seen.
import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './tsl';
import type { LitterSpot } from '../sim/layout';
import { mulberry32 } from '../sim/noise';
import { LOOK, colour } from './shapes';

const { mix, mx_noise_float, positionWorld, smoothstep, uv, vec2, vec3 } = T;

const rgb = (hex: string) => {
  const c = colour(hex);
  return vec3(c.r, c.g, c.b);
};

/** A tube through points, its radius at each, `sides` round: texture coordinates go round it and along it. */
function tube(points: THREE.Vector3[], radii: number[], sides: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const normal: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const along = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let travelled = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    along.subVectors(b, a).normalize();
    side.set(-along.z, 0, along.x).normalize();
    up.crossVectors(side, along).normalize();
    if (i > 0) travelled += points[i].distanceTo(points[i - 1]);
    for (let j = 0; j <= sides; j++) {
      const angle = (j / sides) * Math.PI * 2;
      dir.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
      const p = points[i].clone().addScaledVector(dir, radii[i]);
      pos.push(p.x, p.y, p.z);
      normal.push(dir.x, dir.y, dir.z);
      uvs.push(j / sides, travelled * 4);
    }
  }
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const k = i * (sides + 1) + j;
      const n = k + sides + 1;
      index.push(k, n, k + 1, k + 1, n, n + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

/** A stick a metre long lying along x on the ground: a bent, tapering branch with a twig or two off it. */
function stickGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const thick = 0.024 + rand() * 0.012;
  const main: THREE.Vector3[] = [];
  const radii: number[] = [];
  const bend = (rand() - 0.5) * 0.12;
  for (let i = 0; i <= 6; i++) {
    const s = i / 6;
    main.push(new THREE.Vector3(s - 0.5, thick, bend * Math.sin(s * Math.PI) + (rand() - 0.5) * 0.015));
    radii.push(thick * (1 - 0.55 * s));
  }
  const parts = [tube(main, radii, 5)];
  const twigs = 1 + Math.floor(rand() * 2);
  for (let t = 0; t < twigs; t++) {
    const from = 1 + Math.floor(rand() * 4);
    const start = main[from];
    const angle = (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.6);
    const length = 0.14 + rand() * 0.22;
    const r = radii[from] * 0.45;
    const points: THREE.Vector3[] = [];
    const rs: number[] = [];
    for (let i = 0; i <= 3; i++) {
      const s = (i / 3) * length;
      points.push(new THREE.Vector3(start.x + Math.cos(angle) * s, r + (thick - r) * (1 - i / 3), start.z + Math.sin(angle) * s));
      rs.push(r * (1 - 0.6 * (i / 3)));
    }
    parts.push(tube(points, rs, 4));
  }
  const geo = mergeGeometries(parts)!;
  geo.computeBoundingSphere();
  return geo;
}

/** A pebble about a metre across (scaled down to size): a lumpy, flattened ball resting on its base. */
function pebbleGeometry(seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(0.5, 1);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const flat = 0.45 + rand() * 0.25;
  const stretch = 0.8 + rand() * 0.4;
  const bumps = [rand() * 6, rand() * 6, rand() * 6];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const lump = 1 + 0.12 * Math.sin(v.x * 5 + bumps[0]) * Math.sin(v.z * 4 + bumps[1]) + 0.06 * Math.sin(v.y * 7 + bumps[2]);
    v.multiplyScalar(lump);
    pos.setXYZ(i, v.x * stretch, v.y * flat, v.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  // Resting on the ground, a little sunk in.
  geo.translate(0, -geo.boundingBox!.min.y - 0.12 * flat, 0);
  geo.computeBoundingSphere();
  return geo;
}

function stickMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  // Dry wood with soft stripes along it; each stick's own shade comes from its instance.
  const stripes = smoothstep(0.3, 0.7, mx_noise_float(uv().mul(vec2(3, 0.5))).mul(0.5).add(0.5));
  mat.colorNode = rgb(LOOK.stick).mul(mix(0.85, 1.1, stripes));
  return mat;
}

function pebbleMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  // Grey stone with fine speckles and soft patches; each pebble's own shade comes from its instance.
  const p = positionWorld.mul(38);
  const speckle = mx_noise_float(p).mul(0.5).add(0.5);
  const patch = mx_noise_float(positionWorld.mul(9).add(vec3(3.1, 0, 7.7))).mul(0.5).add(0.5);
  mat.colorNode = mix(rgb(LOOK.pebble[0]), rgb(LOOK.pebble[1]), patch).mul(mix(0.9, 1.08, speckle));
  return mat;
}

export interface Litter {
  group: THREE.Group;
  /** Draws only what's within range of the camera (cheap to call every frame). */
  update(camera: THREE.Vector3): void;
}

/**
 * Sticks and pebbles, drawn within range (metres) of the camera, resting on the ground and following its
 * slope.
 */
export function makeLitter(
  sticks: readonly LitterSpot[],
  pebbles: readonly LitterSpot[],
  range: number,
  groundAt: (x: number, z: number) => number,
): Litter {
  const group = new THREE.Group();
  group.name = 'litter';
  const sets = [
    { spots: sticks, shapes: [0, 1, 2].map((i) => stickGeometry(5_101 + i * 31)), material: stickMaterial(), stick: true },
    { spots: pebbles, shapes: [0, 1, 2].map((i) => pebbleGeometry(7_207 + i * 43)), material: pebbleMaterial(), stick: false },
  ].flatMap(({ spots, shapes, material, stick }) =>
    shapes.map((shape, kind) => {
      const list = spots.filter((s) => s.kind % shapes.length === kind);
      const mesh = new THREE.InstancedMesh(shape, material, Math.max(1, list.length));
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      group.add(mesh);
      const q = new THREE.Quaternion();
      const tilt = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const across = new THREE.Vector3(0, 0, 1);
      const placed = list.map((s) => {
        // A stick lies along its length on the slope; a pebble just sits.
        const half = stick ? s.size / 2 : 0;
        const dx = Math.cos(s.turn) * half;
        const dz = -Math.sin(s.turn) * half;
        const g0 = groundAt(s.x - dx, s.z - dz);
        const g1 = groundAt(s.x + dx, s.z + dz);
        q.setFromAxisAngle(up, s.turn);
        if (stick) q.multiply(tilt.setFromAxisAngle(across, Math.atan2(g1 - g0, s.size)));
        const y = stick ? (g0 + g1) / 2 : groundAt(s.x, s.z);
        const shade = stick ? 0.8 + s.tint * 0.35 : 0.75 + s.tint * 0.5;
        const colour = stick ? new THREE.Color(shade, shade * 0.96, shade * 0.9) : new THREE.Color(shade, shade * (0.97 + s.tint * 0.03), shade * (0.92 + s.tint * 0.08));
        return { spot: s, matrix: new THREE.Matrix4().compose(new THREE.Vector3(s.x, y, s.z), q.clone(), new THREE.Vector3(s.size, s.size, s.size)), colour };
      });
      return { mesh, placed };
    }),
  );
  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    group,
    update(camera) {
      if ((camera.x - last.x) ** 2 + (camera.z - last.z) ** 2 < 4) return;
      last.copy(camera);
      const reach = range * range;
      for (const { mesh, placed } of sets) {
        let n = 0;
        for (const p of placed) {
          if ((p.spot.x - camera.x) ** 2 + (p.spot.z - camera.z) ** 2 > reach) continue;
          mesh.setMatrixAt(n, p.matrix);
          mesh.setColorAt(n, p.colour);
          n++;
        }
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
