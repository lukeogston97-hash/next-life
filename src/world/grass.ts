// Grass: many short, chunky blades in the bright, stylised look, drawn in a square that follows the
// camera, with the ground's own colour carrying on beyond it. Each blade belongs to a fixed spot in the world (worked out from where
// it is, not which blade it is), so moving never makes it jump. Heights and widths: content/world.json.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const {abs, cameraPosition, ceil, clamp, cos, dot, float, hash, instanceIndex, max, mix, mx_noise_float, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, step, textureLevel, time, transformNormalToView, uniform, varying, vec2, vec3 } = T;
import { landUV } from './terrain';
import world from '../../content/world.json';
import type { SkyUniforms } from './sky';
import { LOOK, colour } from './shapes';

export interface GrassField {
  mesh: THREE.Mesh;
  /** Move the square of grass to be centred here (the camera's x, z). */
  follow(x: number, z: number): void;
}

/** One blade: 2 pairs of points and a tip. x is the side (-1 or 1, 0 at the tip), y how far up (0 to 1). */
function bladeGeometry(count: number): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const levels = [0, 0.5];
  const pos: number[] = [];
  for (const t of levels) pos.push(-1, t, 0, 1, t, 0);
  pos.push(0, 1, 0);
  const idx: number[] = [];
  for (let i = 0; i < levels.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const top = (levels.length - 1) * 2;
  idx.push(top, top + 1, levels.length * 2);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.instanceCount = count;
  return geo;
}

export function makeGrass(side: number, size: number, land: THREE.DataTexture, sky: SkyUniforms): GrassField {
  const geo = bladeGeometry(side * side);
  const center = uniform(new THREE.Vector2(0, 0));
  const cell = size / side;
  const half = size / 2;

  // Which world cell this blade sits in right now (it wraps round as the square moves).
  const i = instanceIndex.toFloat();
  const gx = i.mod(side);
  const gz = i.div(side).floor();
  const origin = center.sub(half);
  const ix = gx.add(ceil(origin.x.sub(gx.mul(cell)).div(size)).mul(side));
  const iz = gz.add(ceil(origin.y.sub(gz.mul(cell)).div(size)).mul(side));
  const seed = ix.add(65536.0).toUint().mul(73856093).bitXor(iz.add(65536.0).toUint().mul(19349663));
  const r1 = hash(seed);
  const r2 = hash(seed.add(1));
  const r3 = hash(seed.add(2));
  const r4 = hash(seed.add(3));
  const r5 = hash(seed.add(4));
  const r6 = hash(seed.add(5));
  const r7 = hash(seed.add(6));
  const r8 = hash(seed.add(7));
  const root = vec2(ix.add(r1).mul(cell), iz.add(r2).mul(cell));

  const land4 = textureLevel(land, landUV(root), float(0));
  // Grass grows on open ground that isn't bare (src/world/terrain.ts, makeLandTexture).
  const grassy = smoothstep(0.25, 0.75, land4.g.mul(float(1).sub(land4.b)));
  // Reeds round the pond: most blades there are reeds, tall, thin and stiff.
  const reed = step(0.15, land4.a.mul(r7.mul(0.6).add(0.55)));
  // Flowers: a small share of blades, in patches, with a coloured head.
  const patch = smoothstep(0.3, 0.75, mx_noise_float(root.mul(0.11).add(vec2(13.7, -4.2))).mul(0.5).add(0.5));
  const flower = step(r7, float(world.grass.flowers.share * 2.4).mul(patch)).mul(float(1).sub(reed));
  // Taller and shorter stretches of meadow.
  const tall = mix(0.75, 1.4, smoothstep(0.2, 0.8, mx_noise_float(root.mul(0.085).add(vec2(-7.1, 3.3))).mul(0.5).add(0.5)));
  // Fade out towards the edge of the square, and thin out with distance.
  const off = root.sub(center);
  const away = off.length();
  const fade = float(1).sub(smoothstep(half * 0.72, half, max(abs(off.x), abs(off.y))));
  const keep = step(r6, mix(1.0, 0.45, smoothstep(half * 0.3, half, away)));
  const [reedLo, reedHi] = world.grass.reeds.height;
  const [lowest, highest] = world.grass.height;
  const [thin, thick] = world.grass.width;
  // Flowers stand a little above the grass round them.
  const meadowHeight = mix(lowest, highest, pow(r3, 1.3)).mul(tall).mul(mix(1.0, 1.4, flower)).mul(grassy);
  const height = mix(meadowHeight, mix(reedLo, reedHi, r3), reed).mul(fade).mul(keep);
  // Blades get a little wider further off, so thin ones don't flicker; flower heads are wider still.
  const meadowWidth = mix(thin, thick, r4).mul(mix(1.0, 2.6, flower)).mul(away.mul(0.07).add(1));
  const width = mix(meadowWidth, mix(0.012, 0.02, r4), reed);
  const angle = r5.mul(6.2831853);
  const faceDir = vec2(cos(angle), sin(angle));
  // Wind: slow gusts rolling across the field, and a little flutter.
  const gust = mx_noise_float(root.mul(0.06).add(vec2(time.mul(0.22), time.mul(0.13)))).mul(0.5).add(0.5);
  const flutter = sin(time.mul(2.3).add(r1.mul(30.0))).mul(0.05);
  const windDir = normalize(vec2(1.0, 0.35));
  const lean = mix(0.12, 0.4, r4).add(gust.mul(0.45)).add(flutter).mul(mix(1.0, 0.32, reed)).mul(mix(1.0, 0.6, flower));
  const leanDir = normalize(faceDir.mul(0.6).add(windDir.mul(gust.mul(1.3).add(0.2))));

  const t = positionGeometry.y;
  const taper = pow(float(1).sub(t), 0.7);
  const across = vec2(faceDir.y.negate(), faceDir.x).mul(positionGeometry.x.mul(width).mul(0.5).mul(taper));
  const bend = leanDir.mul(lean.mul(t.mul(t)).mul(height));
  const up = t.mul(height).mul(float(1).sub(lean.mul(lean).mul(t.mul(t)).mul(0.35)));

  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  mat.positionNode = vec3(root.x.add(across.x).add(bend.x), land4.r.add(up), root.y.add(across.y).add(bend.y));

  // Colours worked out once per blade, then passed on to the pixels: the meadow's own greens
  // (the same patches as the ground's, src/world/terrain.ts), lighter at the tips.
  const rgb = (hex: string) => {
    const c = colour(hex);
    return vec3(c.r, c.g, c.b);
  };
  const lush = mx_noise_float(root.mul(0.045).add(vec2(5.3, 9.1))).mul(0.5).add(0.5);
  const green = mix(rgb(LOOK.meadow[0]), rgb(LOOK.meadow[1]), smoothstep(0.2, 0.85, lush)).mul(mix(0.9, 1.1, r1));
  const meadowTip = mix(green.mul(1.08), rgb(LOOK.grassTips), mix(0.25, 0.6, r4));
  const reedTip = mix(rgb(LOOK.reeds[0]), rgb(LOOK.reeds[1]), r1);
  const tip = varying(mix(meadowTip, reedTip, reed));
  const rootCol = varying(mix(green.mul(0.62), rgb(LOOK.reeds[0]).mul(0.6), reed));
  const flowers = world.grass.flowers.colours.map((hex) => new THREE.Color(hex));
  const pickF = (i: number) => vec3(flowers[i].r, flowers[i].g, flowers[i].b);
  const flowerCol = varying(
    mix(mix(pickF(0), pickF(1), step(0.25, r8)), mix(pickF(2), pickF(3 % flowers.length), step(0.75, r8)), step(0.5, r8)),
  );
  // Some reeds carry a dark seed head.
  const head = varying(flower.add(reed.mul(step(0.78, r8)).mul(2.0)));
  const vT = varying(t);
  const vLean = varying(leanDir);

  const blade = mix(rootCol, tip, smoothstep(0.0, 0.9, vT));
  const top = smoothstep(0.8, 0.86, vT);
  const withFlower = mix(blade, flowerCol, top.mul(step(0.5, head).mul(step(head, 1.5))));
  mat.colorNode = mix(withFlower, rgb(LOOK.reedHead), top.mul(step(1.5, head)));
  // Mostly-up normals leaning with the blade: a soft field, not shiny strips.
  mat.normalNode = transformNormalToView(normalize(vec3(vLean.x.mul(0.35), 1.0, vLean.y.mul(0.35))));
  // Light coming through the blades when looking towards the sun.
  const view = normalize(positionWorld.sub(cameraPosition));
  const through = pow(clamp(dot(view, normalize(sky.sunDir)), 0.0, 1.0), 5.0).mul(vT).mul(0.3);
  mat.emissiveNode = sky.sunLight.mul(tip).mul(through);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'grass';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return {
    mesh,
    follow(x, z) {
      center.value.set(x, z);
    },
  };
}
