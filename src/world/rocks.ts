// Rocks in the bright, stylised look: three chunky shapes made in code, with flat, cut faces in light
// greys, placed as instances and partly sunk into the ground. Rocks in the forest grow moss on top;
// stones by the water have none.
import * as THREE from 'three/webgpu';
import { heightAt, pondReach } from '../sim/land';
import { forestAt, type RockSpot } from '../sim/layout';
import { mulberry32 } from '../sim/noise';
import { LOOK, ShapeBuilder, colour, ease } from './shapes';
import { T } from './tsl';

const { attribute, instancedBufferAttribute, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, vec3 } = T;

/** The rock's own colours, with moss on its upper faces as much as each rock's moss value says. */
function mossyMaterial(moss: THREE.InstancedBufferAttribute): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0 });
  const stone = attribute('color', 'vec3');
  const patches = smoothstep(0.3, 0.7, mx_noise_float(positionWorld.mul(1.4)).mul(0.5).add(0.5));
  const top = smoothstep(0.3, 0.75, normalWorld.y);
  const amount = instancedBufferAttribute(moss).mul(top).mul(mix(0.5, 1.0, patches));
  const green = colour(LOOK.moss);
  mat.colorNode = mix(stone, vec3(green.r, green.g, green.b).mul(mix(0.85, 1.1, patches)), amount);
  return mat;
}

/** A rock's shape, and a simpler one for rocks away from you. About 1 across, sitting on y = 0. */
export interface RockShape {
  geometry: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
}

function rockGeometry(detail: number, seed: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const a = [rand() * 6, rand() * 6, rand() * 6];
  const stretch = new THREE.Vector3(0.9 + rand() * 0.3, 0.72 + rand() * 0.22, 0.85 + rand() * 0.3);
  const base = new THREE.IcosahedronGeometry(0.5, detail);
  const P = base.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const d = v.clone().normalize();
    // Big, soft dents and bulges (the same for the near and far shapes), and a flatter bottom.
    const bump = 1 + 0.14 * Math.sin(d.x * 3.1 + a[0]) * Math.sin(d.y * 2.7 + a[1]) + 0.1 * Math.sin(d.z * 4.3 + d.x * 2 + a[2]);
    v.copy(d).multiplyScalar(0.5 * bump).multiply(stretch);
    if (v.y < -0.08) v.y = -0.08 + (v.y + 0.08) * 0.45;
    P.setXYZ(i, v.x, v.y, v.z);
  }
  const lo = colour(LOOK.rock[0]);
  const hi = colour(LOOK.rock[1]);
  const b = new ShapeBuilder();
  let face = -1;
  let shade = 0;
  b.add(base, new THREE.Matrix4(), (_p, n, c) => {
    // Each face its own shade, lighter facing up, so the cut faces read.
    face++;
    if (face % 3 === 0) shade = rand();
    c.copy(lo).lerp(hi, Math.min(1, 0.15 + 0.45 * shade + 0.4 * ease(-0.2, 0.9, n.y)));
  }, { flat: true });
  base.dispose();
  const geo = b.build();
  // Sit it on y = 0, a little sunk in.
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox!.min.y - 0.04, 0);
  return geo;
}

/** The three rock shapes, near and far. */
export function makeRockShapes(): RockShape[] {
  return [0, 1, 2].map((k) => ({ geometry: rockGeometry(2, 11 + k * 17), far: rockGeometry(1, 11 + k * 17) }));
}

function mossOn(s: RockSpot, n: number): number {
  if (pondReach(s.x, s.z) < 1.3) return 0;
  const vary = 0.55 + 0.45 * Math.abs(Math.sin(n * 12.9898 + s.x * 0.37));
  return Math.min(1, 0.05 + 0.85 * forestAt(s.x, s.z)) * vary;
}

export interface Rocks {
  group: THREE.Group;
  /** Draws only the rocks within range of the camera (cheap to call every frame). */
  update(camera: THREE.Vector3): void;
}

/**
 * range: rocks further than this from the camera (metres) aren't drawn, the bigger ones a little further.
 * Within detail they have their full shape and cast shadows; further off, a simpler shape and no shadow.
 */
export function makeRocks(spots: RockSpot[], shapes: RockShape[], range: number, detail: number, groundAt = heightAt): Rocks {
  const group = new THREE.Group();
  group.name = 'rocks';
  if (shapes.length === 0) return { group, update() {} };
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const kinds = shapes.flatMap((shape, kind) => {
    const list = spots.filter((s) => s.kind % shapes.length === kind);
    if (list.length === 0) return [];
    // Each rock's place, and how mossy it is, worked out once; the mesh holds those in range.
    const placed = list.map((s, i) => {
      e.set(s.tilt, s.turn, s.tilt * 0.6);
      q.setFromEuler(e);
      const sink = s.size * 0.2 * s.flat;
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(s.x, groundAt(s.x, s.z) - sink, s.z), q, new THREE.Vector3(s.size, s.size * 0.85 * s.flat, s.size));
      return { spot: s, matrix, moss: mossOn(s, i), reach: range * (s.size >= 1 ? 1.3 : 1) };
    });
    const meshes = [shape.geometry, shape.far].map((geometry, far) => {
      const moss = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1).setUsage(THREE.DynamicDrawUsage);
      const mesh = new THREE.InstancedMesh(geometry, mossyMaterial(moss), list.length);
      mesh.castShadow = far === 0;
      mesh.receiveShadow = true;
      mesh.count = 0;
      group.add(mesh);
      return { mesh, moss };
    });
    return [{ near: meshes[0], far: meshes[1], placed }];
  });
  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    group,
    update(camera) {
      if ((camera.x - last.x) ** 2 + (camera.z - last.z) ** 2 < 4) return;
      last.copy(camera);
      for (const { near, far, placed } of kinds) {
        const counts = [0, 0];
        for (const p of placed) {
          const d2 = (p.spot.x - camera.x) ** 2 + (p.spot.z - camera.z) ** 2;
          if (d2 > p.reach * p.reach) continue;
          const which = d2 < detail * detail ? 0 : 1;
          const { mesh, moss } = which === 0 ? near : far;
          mesh.setMatrixAt(counts[which], p.matrix);
          moss.setX(counts[which], p.moss);
          counts[which]++;
        }
        [near, far].forEach(({ mesh, moss }, i) => {
          mesh.count = counts[i];
          mesh.visible = counts[i] > 0;
          mesh.instanceMatrix.needsUpdate = true;
          moss.needsUpdate = true;
          mesh.computeBoundingSphere();
        });
      }
    },
  };
}
