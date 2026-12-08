// Ferns: clumps of arching fronds on the forest floor (src/sim/layout.ts, fernSpots), drawn only near
// the camera, where they can be seen. In the bright, stylised look, each frond's leafy outline is drawn
// in the shader (no texture): bright green, darker low in the clump, with a rib down the middle.
import * as THREE from 'three/webgpu';
import { T } from './tsl';
import type { FernSpot } from '../sim/layout';
import { mulberry32 } from '../sim/noise';
import type { SkyUniforms } from './sky';
import { LOOK, colour } from './shapes';

const { abs, cameraPosition, clamp, dot, float, mix, normalize, positionLocal, positionWorld, pow, sin, smoothstep, step, time, uv, vec3 } = T;

const rgb = (hex: string) => {
  const c = colour(hex);
  return vec3(c.r, c.g, c.b);
};

/**
 * One clump of fronds round a middle, arching out and down: a few younger ones standing up in the middle,
 * longer ones round them leaning out further. Sizes are for fronds about a metre long.
 */
function clumpGeometry(seed: number, fronds: number, spread: number): THREE.BufferGeometry {
  const rand = mulberry32(seed);
  const pos: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const along = 5;
  const inner = Math.round(fronds * 0.3);
  for (let f = 0; f < fronds; f++) {
    const middle = f < inner;
    const length = middle ? 0.62 + rand() * 0.2 : 0.8 + rand() * 0.35;
    // Long and narrow, as the frond's picture is drawn to fill the strip.
    const width = length * 0.36;
    const ring = middle ? f / inner : (f - inner) / (fronds - inner);
    const turn = ring * Math.PI * 2 + (middle ? 0.4 : 0) + (rand() - 0.5) * 0.6;
    const out = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
    const side = new THREE.Vector3(-out.z, 0, out.x);
    // Rises steeply from the middle, then arches over towards the ground; the outer ones lean further.
    const rise = middle ? 1.32 + rand() * 0.15 : 1.05 + rand() * 0.25 - spread * 0.25;
    const droop = middle ? 0.6 + rand() * 0.3 : 1.0 + rand() * 0.45 + spread * 0.3;
    const at = new THREE.Vector3().addScaledVector(out, 0.04);
    const base = pos.length / 3;
    for (let k = 0; k <= along; k++) {
      const s = k / along;
      const angle = rise - droop * s ** 1.4;
      // The frond's middle line, and a slight fold along it so it catches the light.
      const dir = new THREE.Vector3().addScaledVector(out, Math.cos(angle)).setY(Math.sin(angle));
      if (k > 0) at.addScaledVector(dir, length / along);
      const fold = width * 0.07 * Math.sin(Math.PI * Math.min(1, s * 1.3));
      for (let c = 0; c < 3; c++) {
        const across = (c - 1) * 0.5;
        const p = at.clone().addScaledVector(side, across * width);
        p.y += c === 1 ? fold : 0;
        pos.push(p.x, p.y, p.z);
        uvs.push(c / 2, s);
      }
    }
    for (let k = 0; k < along; k++) {
      for (let c = 0; c < 2; c++) {
        const a = base + k * 3 + c;
        const b = a + 1;
        const d = a + 3;
        const e = b + 3;
        index.push(a, b, d, b, e, d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function fernMaterial(sky: SkyUniforms): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.8, metalness: 0, alphaTest: 0.5 });
  const along = uv().y;
  const across = abs(uv().x.sub(0.5)).mul(2);
  // The frond's outline: widest past the middle, coming to a point, with a notch for each pair of leaflets.
  const shape = pow(sin(clamp(along.mul(1.04), 0.0, 1.0).mul(Math.PI)), 0.75).mul(abs(sin(along.mul(30.0))).mul(0.3).add(0.7));
  mat.opacityNode = step(across, shape.mul(0.96));
  // Darker low in the clump, where the fronds shade each other, with a darker rib down the middle.
  const rib = smoothstep(0.09, 0.0, across);
  const col = mix(rgb(LOOK.fern[0]), rgb(LOOK.fern[1]), smoothstep(0.0, 0.9, along)).mul(mix(1.0, 0.72, rib)).mul(mix(0.7, 1.0, smoothstep(0.0, 0.45, along)));
  mat.colorNode = col;
  // A gentle sway, more at the tips.
  const p = positionLocal;
  const phase = dot(positionWorld.xz, T.vec2(0.7, 1.3));
  const tip = along.mul(along);
  mat.positionNode = p.add(vec3(sin(time.mul(1.3).add(phase)), 0, sin(time.mul(1.1).add(phase.mul(1.4)))).mul(tip.mul(0.035)));
  // Light through the fronds when looking towards the sun.
  const view = normalize(positionWorld.sub(cameraPosition));
  const through = pow(clamp(dot(view, normalize(sky.sunDir)), 0.0, 1.0), 2.5).mul(float(0.3));
  mat.emissiveNode = sky.sunLight.mul(col).mul(through);
  return mat;
}

export interface Ferns {
  group: THREE.Group;
  /** Draws the ferns near the camera (cheap to call every frame: it only works when the camera has moved). */
  update(camera: THREE.Vector3): void;
}

/** range: ferns closer than this to the camera are drawn (metres). */
export function makeFerns(spots: readonly FernSpot[], sky: SkyUniforms, range: number, groundAt: (x: number, z: number) => number): Ferns {
  const group = new THREE.Group();
  group.name = 'ferns';
  const material = fernMaterial(sky);
  const kinds = [clumpGeometry(7, 14, 0), clumpGeometry(11, 18, 1)].map((geo, kind) => {
    const list = spots.filter((s) => s.kind === kind);
    const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.count = 0;
    group.add(mesh);
    // Each fern's place, worked out once.
    const up = new THREE.Vector3(0, 1, 0);
    const placed = list.map((s) => ({
      spot: s,
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(s.x, groundAt(s.x, s.z) - 0.03, s.z),
        new THREE.Quaternion().setFromAxisAngle(up, s.turn),
        new THREE.Vector3(s.size, s.size * (0.85 + s.tint * 0.3), s.size),
      ),
      tint: new THREE.Color(0.92 + s.tint * 0.16, 0.94 + s.tint * 0.1, 0.86 + (1 - s.tint) * 0.14),
    }));
    return { mesh, placed };
  });

  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    group,
    update(camera) {
      if ((camera.x - last.x) ** 2 + (camera.z - last.z) ** 2 < 4) return;
      last.copy(camera);
      const reach = range * range;
      for (const { mesh, placed } of kinds) {
        let n = 0;
        for (const p of placed) {
          if ((p.spot.x - camera.x) ** 2 + (p.spot.z - camera.z) ** 2 > reach) continue;
          mesh.setMatrixAt(n, p.matrix);
          mesh.setColorAt(n, p.tint);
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
