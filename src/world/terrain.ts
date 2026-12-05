// The ground: a mesh shaped by src/sim/land.ts, and a small texture of the same land
// (height, grass, bare ground) that the grass and the ground's look read from.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const { mix, mx_noise_float, normalMap, positionWorld, rotateUV, smoothstep, texture, uv, vec2, vec3 } = T;
import { LAND_HALF, WATER_LEVEL, bareAt, heightAt, reedsAt } from '../sim/land';

/** Land data: one texel a metre, covering the whole drawn land. */
export const DATA_STEP = 1;
export const DATA_SIZE = Math.round((2 * LAND_HALF) / DATA_STEP) + 1;

/** Height in R, grass in G, bare ground in B, reeds in A. Half floats so it filters smoothly everywhere. */
export function makeLandTexture(): THREE.DataTexture {
  const n = DATA_SIZE;
  const data = new Uint16Array(n * n * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) {
    const z = -LAND_HALF + j * DATA_STEP;
    for (let i = 0; i < n; i++) {
      const x = -LAND_HALF + i * DATA_STEP;
      const bare = bareAt(x, z);
      const k = (j * n + i) * 4;
      data[k] = half(heightAt(x, z));
      data[k + 1] = half(1 - bare);
      data[k + 2] = half(bare);
      data[k + 3] = half(reedsAt(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Texture coordinates in the land texture for a world x, z (node). */
export function landUV(xz: ReturnType<typeof vec2>) {
  return xz.add(LAND_HALF).div(DATA_STEP).add(0.5).div(DATA_SIZE);
}

export interface GroundTextures {
  grass: THREE.Texture;
  dirt: THREE.Texture;
  dirtNormal: THREE.Texture;
}

export function makeGround(step: number, land: THREE.DataTexture, tex: GroundTextures): THREE.Mesh {
  const segs = Math.round((2 * LAND_HALF) / step);
  const n = segs + 1;
  const positions = new Float32Array(n * n * 3);
  // Texture coordinates follow the ground (one unit every 3.1 m), so normal maps get a proper slope.
  const uvs = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) {
    const z = -LAND_HALF + (j * 2 * LAND_HALF) / segs;
    for (let i = 0; i < n; i++) {
      const x = -LAND_HALF + (i * 2 * LAND_HALF) / segs;
      const k = (j * n + i) * 3;
      positions[k] = x;
      positions[k + 1] = heightAt(x, z);
      positions[k + 2] = z;
      uvs[(j * n + i) * 2] = x / 3.1;
      uvs[(j * n + i) * 2 + 1] = z / 3.1;
    }
  }
  const index = new Uint32Array(segs * segs * 6);
  let p = 0;
  for (let j = 0; j < segs; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index.set([a, c, b, b, c, d], p);
      p += 6;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.96, metalness: 0 });
  const xz = positionWorld.xz;
  const bare = smoothstep(0.12, 0.85, texture(land, landUV(xz)).b);
  // Two samples of the grass at different sizes and angles hide the repeat.
  const g1 = texture(tex.grass, xz.div(2.6)).rgb;
  const g2 = texture(tex.grass, rotateUV(xz.div(7.3), 0.7, vec2(0))).rgb;
  const grass = mix(g1, g2, 0.45).mul(vec3(0.86, 0.92, 0.7));
  const dirt = texture(tex.dirt, uv()).rgb.mul(vec3(0.95, 0.9, 0.86));
  // Large soft patches of lighter and darker ground.
  const macro = mx_noise_float(xz.mul(0.035)).mul(0.5).add(0.5);
  // Mud by and under the pond is wet: darker and shinier.
  const wet = smoothstep(WATER_LEVEL + 0.05, WATER_LEVEL - 0.1, positionWorld.y);
  mat.colorNode = mix(grass, dirt, bare).mul(mix(0.74, 1.1, macro)).mul(mix(1.0, 0.62, wet));
  mat.roughnessNode = mix(0.96, 0.62, wet);
  mat.normalNode = normalMap(texture(tex.dirtNormal, uv()), vec2(mix(0.25, 1.0, bare)));

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  return mesh;
}
