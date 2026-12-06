// Rocks: three scanned-style rock shapes, placed as instances, partly sunk into the ground. Rocks in
// the forest grow moss on top; stones by the water have none.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heightAt, pondReach } from '../sim/land';
import { forestAt, type RockSpot } from '../sim/layout';
import { T } from './tsl';

const { instancedBufferAttribute, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, texture, uv, vec3 } = T;

/** The rock's own look, with moss on its upper faces as much as each rock's moss value says. */
function mossyMaterial(src: THREE.MeshStandardMaterial, moss: THREE.InstancedBufferAttribute): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  mat.normalMap = src.normalMap;
  mat.roughnessMap = src.roughnessMap;
  mat.aoMap = src.aoMap;
  const stone = src.map ? texture(src.map, uv()).rgb.mul(src.color) : vec3(src.color.r, src.color.g, src.color.b);
  const patches = smoothstep(0.3, 0.7, mx_noise_float(positionWorld.mul(2.2)).mul(0.5).add(0.5));
  const top = smoothstep(0.25, 0.8, normalWorld.y);
  const amount = instancedBufferAttribute(moss).mul(top).mul(mix(0.45, 1.0, patches));
  // Moss keeps a little of the stone's shading, so the shape still shows through.
  const mossColour = vec3(0.075, 0.13, 0.03).mul(mix(0.75, 1.2, patches)).mul(stone.dot(vec3(0.33)).mul(1.5).add(0.55));
  mat.colorNode = mix(stone, mossColour, amount);
  return mat;
}

export async function loadRockShapes(url: string): Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material }[]> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const shapes: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    // Centre each rock on its base and make it 1 m across, so sizes in the layout are in metres.
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    const s = 1 / Math.max(size.x, size.z, 0.001);
    g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    g.scale(s, s, s);
    g.computeBoundingSphere();
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.roughness = 1;
    mat.metalness = 0;
    shapes.push({ geometry: g, material: mat });
  });
  return shapes;
}

/** How mossy a rock is: well into the forest, a lot; in the meadow, a little; by the water, none. */
function mossOn(s: RockSpot, n: number): number {
  if (pondReach(s.x, s.z) < 1.3) return 0;
  const vary = 0.55 + 0.45 * Math.abs(Math.sin(n * 12.9898 + s.x * 0.37));
  return Math.min(1, 0.1 + 0.85 * forestAt(s.x, s.z)) * vary;
}

export interface Rocks {
  group: THREE.Group;
  /** Draws only the rocks within range of the camera (cheap to call every frame). */
  update(camera: THREE.Vector3): void;
}

/** range: rocks further than this from the camera (metres) aren't drawn; the bigger ones a little further. */
export function makeRocks(spots: RockSpot[], shapes: { geometry: THREE.BufferGeometry; material: THREE.Material }[], range: number, groundAt = heightAt): Rocks {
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
      const sink = s.size * 0.28 * s.flat;
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(s.x, groundAt(s.x, s.z) - sink, s.z), q, new THREE.Vector3(s.size, s.size * 0.8 * s.flat, s.size));
      return { spot: s, matrix, moss: mossOn(s, i), reach: range * (s.size >= 1 ? 1.3 : 1) };
    });
    const moss = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1).setUsage(THREE.DynamicDrawUsage);
    const mesh = new THREE.InstancedMesh(shape.geometry, mossyMaterial(shape.material as THREE.MeshStandardMaterial, moss), list.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    group.add(mesh);
    return [{ mesh, moss, placed }];
  });
  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    group,
    update(camera) {
      if ((camera.x - last.x) ** 2 + (camera.z - last.z) ** 2 < 4) return;
      last.copy(camera);
      for (const { mesh, moss, placed } of kinds) {
        let n = 0;
        for (const p of placed) {
          if ((p.spot.x - camera.x) ** 2 + (p.spot.z - camera.z) ** 2 > p.reach * p.reach) continue;
          mesh.setMatrixAt(n, p.matrix);
          moss.setX(n, p.moss);
          n++;
        }
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
        moss.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
