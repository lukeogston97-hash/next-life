// The ground: a mesh shaped by src/sim/land.ts, and a small texture of the same land
// (height, grass, bare ground) that the grass and the ground's look read from.
// In the bright, stylised look the ground is painted in the shader from the world's colours
// (content/world.json, look): no photo textures.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const { abs, cameraPosition, clamp, dot, float, fract, fwidth, length, max, mix, mx_noise_float, positionWorld, smoothstep, step, texture, vec2, vec3 } = T;
import { LAND_HALF, ROAD, ROAD_DIR, ROAD_LENGTH, ROAD_START, bareAt, heightAt, roadAt } from '../sim/land';
import { forestAt } from '../sim/layout';
import { noise2, smoothstep as ease } from '../sim/noise';
import { LOOK, colour } from './shapes';

const rgb = (hex: string) => {
  const c = colour(hex);
  return vec3(c.r, c.g, c.b);
};

const forestGrass = noise2(61_377_102);

/** Land data: one texel a metre, covering the whole drawn land. */
export const DATA_STEP = 1;
export const DATA_SIZE = Math.round((2 * LAND_HALF) / DATA_STEP) + 1;

/**
 * Height in R, open ground in G (not forest floor: 1 in the meadow, 0 well in the trees), bare ground
 * in B, the road in A. Grass grows on open ground that isn't bare or road: G times (1 - B) times (1 - A).
 * Half floats so it filters smoothly everywhere.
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
      const forest = forestAt(x, z) * (1 - 0.75 * ease(0.05, 0.6, forestGrass(x / 11, z / 11)));
      data[k + 1] = half(1 - forest);
      data[k + 2] = half(bare);
      data[k + 3] = half(roadAt(x, z));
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
 * the ground between the blades is in their shade, and beyond them it takes on the meadow's colour,
 * so the blades don't stop at a line.
 */
export function makeGround(step: number, land: THREE.DataTexture, grassReach: number): THREE.Mesh {
  const segs = Math.round((2 * LAND_HALF) / step);
  const n = segs + 1;
  const positions = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    const z = -LAND_HALF + (j * 2 * LAND_HALF) / segs;
    for (let i = 0; i < n; i++) {
      const x = -LAND_HALF + (i * 2 * LAND_HALF) / segs;
      const k = (j * n + i) * 3;
      positions[k] = x;
      positions[k + 1] = heightAt(x, z);
      positions[k + 2] = z;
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
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const xz = positionWorld.xz;
  const land4 = texture(land, landUV(xz));
  const bare = smoothstep(0.12, 0.85, land4.b);
  const forest = smoothstep(0.1, 0.8, float(1).sub(land4.g));
  // Big soft patches of lighter and darker green, and a fine grain so it doesn't look flat.
  const patches = mx_noise_float(xz.mul(0.045).add(vec2(5.3, 9.1))).mul(0.5).add(0.5);
  const grain = mx_noise_float(xz.mul(1.1)).mul(0.5).add(0.5);
  const meadow = mix(rgb(LOOK.meadow[0]), rgb(LOOK.meadow[1]), smoothstep(0.2, 0.85, patches)).mul(mix(0.95, 1.05, grain));
  // Close by, the ground between the blades is in their shade.
  const fromEye = xz.sub(cameraPosition.xz).length();
  const grass = mix(meadow.mul(0.78), meadow, smoothstep(grassReach * 0.45, grassReach * 0.95, fromEye));
  // The forest floor: mossy green with patches of fallen needles.
  const needles = smoothstep(0.35, 0.75, mx_noise_float(xz.mul(0.13).add(vec2(-3.3, 8.7))).mul(0.5).add(0.5));
  const floor = mix(rgb(LOOK.forestFloor[0]), rgb(LOOK.forestFloor[1]), needles).mul(mix(0.94, 1.05, grain));
  // Bare earth: warm browns.
  const earth = mix(rgb(LOOK.bare[0]), rgb(LOOK.bare[1]), smoothstep(0.3, 0.7, mx_noise_float(xz.mul(0.3)).mul(0.5).add(0.5))).mul(mix(0.94, 1.05, grain));
  // Out in the meadow, bare patches are worn grass with a little earth showing; in the forest, darker floor.
  const worn = mix(grass, earth, smoothstep(0.55, 1.0, land4.b).mul(0.7));
  const ground = mix(mix(grass, floor, forest), mix(worn, floor.mul(0.9), forest), bare);
  mat.colorNode = paintRoad(xz, ground, grain);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The road (content/world.json, road), painted onto the ground so it follows it exactly: grey asphalt with
 * a dashed white line down the middle and a thin line along each edge, and a gravel verge beside it.
 * Worked out per pixel from the road's line, so its edges stay crisp close up and don't shimmer far off.
 */
function paintRoad(xz: any, ground: any, grain: any) {
  const half = ROAD.width / 2;
  const rel = xz.sub(vec2(ROAD_START.x, ROAD_START.z));
  const dir = vec2(ROAD_DIR.x, ROAD_DIR.z);
  const along = clamp(dot(rel, dir), 0.0, ROAD_LENGTH);
  const across = length(rel.sub(dir.mul(along)));
  // How far a pixel covers here, for soft edges just a pixel wide.
  const px = max(fwidth(across), 0.004);
  const asphalt = smoothstep(px.add(half), float(half).sub(px), across);
  const verge = smoothstep(half + 0.75, half + 0.2, across).mul(float(1).sub(asphalt));
  // Lines: 3 m dashes with 3 m gaps down the middle, a solid line 0.3 m in from each edge.
  const dash = step(fract(along.div(6.0)), 0.5);
  const centre = smoothstep(px.add(0.065), float(0.065).sub(px), across).mul(dash);
  const edge = smoothstep(px.add(0.05), float(0.05).sub(px), abs(across.sub(half - 0.3)));
  const tarmac = rgb(LOOK.road).mul(mix(0.94, 1.05, grain)).mul(mix(1.0, 0.92, smoothstep(0.4, 0.8, mx_noise_float(xz.mul(0.35)).mul(0.5).add(0.5))));
  const road = mix(tarmac, rgb(LOOK.roadLines), max(centre, edge).mul(0.92));
  return mix(mix(ground, rgb(LOOK.verge).mul(mix(0.9, 1.08, grain)), verge.mul(0.85)), road, asphalt);
}
