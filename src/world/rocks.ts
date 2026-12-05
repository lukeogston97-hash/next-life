// Rocks: three scanned-style rock shapes, placed as instances, partly sunk into the ground.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { heightAt } from '../sim/land';
import type { RockSpot } from '../sim/layout';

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

export function makeRocks(spots: RockSpot[], shapes: { geometry: THREE.BufferGeometry; material: THREE.Material }[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rocks';
  if (shapes.length === 0) return group;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  shapes.forEach((shape, kind) => {
    const list = spots.filter((s) => s.kind % shapes.length === kind);
    if (list.length === 0) return;
    const mesh = new THREE.InstancedMesh(shape.geometry, shape.material, list.length);
    list.forEach((s, i) => {
      e.set(s.tilt, s.turn, s.tilt * 0.6);
      q.setFromEuler(e);
      const sink = s.size * 0.28 * s.flat;
      m.compose(new THREE.Vector3(s.x, heightAt(s.x, s.z) - sink, s.z), q, new THREE.Vector3(s.size, s.size * 0.8 * s.flat, s.size));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
