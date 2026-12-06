// The ground: a mesh shaped by src/sim/land.ts, and a small texture of the same land
// (height, grass, bare ground) that the grass and the ground's look read from.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const { cameraPosition, float, mix, mx_noise_float, normalMap, positionWorld, rotateUV, smoothstep, texture, uv, vec2, vec3 } = T;
import { LAND_HALF, WATER_LEVEL, bareAt, heightAt, reedsAt } from '../sim/land';
import { forestAt } from '../sim/layout';
import { noise2, smoothstep as ease } from '../sim/noise';

const forestGrass = noise2(61_377_102);

/** Land data: one texel a metre, covering the whole drawn land. */
export const DATA_STEP = 1;
export const DATA_SIZE = Math.round((2 * LAND_HALF) / DATA_STEP) + 1;

/**
 * Height in R, open ground in G (not forest floor: 1 in the meadow, 0 well in the trees), bare ground
 * in B, reeds in A. Grass grows on open ground that isn't bare: G times (1 - B). Half floats so it
 * filters smoothly everywhere.
 */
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
      // In the forest, grass only in patches where light gets in.
      const forest = forestAt(x, z) * (1 - 0.65 * ease(0.15, 0.65, forestGrass(x / 11, z / 11)));
      data[k + 1] = half(1 - forest);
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

/**
 * The height of the ground as it's drawn: the mesh's flat triangles between its grid points. The land's
 * own heights (src/sim/land.ts) are smooth curves, which the mesh can sit up to several centimetres above
 * or below between grid points (more on Low), so people stand on this, or their feet would sink in.
 */
export function drawnGround(step: number): (x: number, z: number) => number {
  const segs = Math.round((2 * LAND_HALF) / step);
  const cell = (2 * LAND_HALF) / segs;
  const at = (i: number, j: number) => heightAt(-LAND_HALF + i * cell, -LAND_HALF + j * cell);
  return (x, z) => {
    const fx = Math.min(segs - 1e-6, Math.max(0, (x + LAND_HALF) / cell));
    const fz = Math.min(segs - 1e-6, Math.max(0, (z + LAND_HALF) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    // The same two triangles per square as the mesh below: (a, c, b) and (b, c, d).
    if (u + v <= 1) {
      const a = at(i, j);
      return a + (at(i + 1, j) - a) * u + (at(i, j + 1) - a) * v;
    }
    const d = at(i + 1, j + 1);
    return d + (at(i, j + 1) - d) * (1 - u) + (at(i + 1, j) - d) * (1 - v);
  };
}

/**
 * The ground. grassReach is how far out from the camera grass blades are drawn (src/world/grass.ts):
 * beyond it the ground takes on the meadow's colour, so the blades don't stop at a line.
 */
export function makeGround(step: number, land: THREE.DataTexture, tex: GroundTextures, grassReach: number): THREE.Mesh {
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
  const land4 = texture(land, landUV(xz));
  const bare = smoothstep(0.12, 0.85, land4.b);
  const forest = smoothstep(0.1, 0.8, float(1).sub(land4.g));
  // Two samples of the grass at different sizes and angles hide the repeat.
  const g1 = texture(tex.grass, xz.div(2.6)).rgb;
  const g2 = texture(tex.grass, rotateUV(xz.div(7.3), 0.7, vec2(0))).rgb;
  const soil = mix(g1, g2, 0.45).mul(vec3(0.86, 0.92, 0.7));
  // Close by, the ground between the blades is in their shade. Further out, where the blades give way
  // to the ground, it's as light as the meadow seen from a distance (the photo's own detail kept).
  const lush = mx_noise_float(xz.mul(0.05).add(vec2(5.3, 9.1))).mul(0.5).add(0.5);
  const meadow = soil.mul(vec3(2.8, 3.2, 3.0)).mul(mix(0.88, 1.08, lush));
  const fromEye = xz.sub(cameraPosition.xz).length();
  const grass = mix(soil, meadow, smoothstep(grassReach * 0.45, grassReach * 0.95, fromEye));
  const dirt = texture(tex.dirt, uv()).rgb.mul(vec3(0.95, 0.9, 0.86));
  // The forest floor: dark needles and leaf litter, with patches of moss.
  const moss = smoothstep(0.5, 0.82, mx_noise_float(xz.mul(0.16).add(vec2(-3.3, 8.7))).mul(0.5).add(0.5));
  // Light tan, dry needles and dirt (smoother than bare dirt), with patches of moss.
  const litter = mix(mix(vec3(0.068, 0.042, 0.031), dirt, 0.6).mul(vec3(4.0, 5.0, 3.7)), vec3(0.14, 0.19, 0.06), moss.mul(0.6));
  // Large soft patches of lighter and darker ground.
  const macro = mx_noise_float(xz.mul(0.035)).mul(0.5).add(0.5);
  // Mud by and under the pond is wet: darker and shinier.
  const wet = smoothstep(WATER_LEVEL + 0.05, WATER_LEVEL - 0.1, positionWorld.y);
  // Bare ground in the forest is the same dry floor, a little darker.
  const ground = mix(dirt, litter.mul(0.82), forest);
  mat.colorNode = mix(mix(grass, litter, forest), ground, bare).mul(mix(0.74, 1.1, macro)).mul(mix(1.0, 0.62, wet));
  mat.roughnessNode = mix(0.96, 0.62, wet);
  mat.normalNode = normalMap(texture(tex.dirtNormal, uv()), vec2(mix(0.25, 1.0, bare)));

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  return mesh;
}
