// Fallen logs on the forest floor (src/sim/layout.ts, logSpots), in the bright, stylised look: brown
// bark, moss along the top, pale wood with rings at the broken ends. All the logs are one mesh, as they
// never move.
import * as THREE from 'three/webgpu';
import { T } from './tsl';
import { forestAt, logPose, type LogSpot } from '../sim/layout';
import { mulberry32 } from '../sim/noise';
import { LOOK, colour } from './shapes';

const { attribute, float, fract, length, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, uv, vec2, vec3 } = T;

const rgb = (hex: string) => {
  const c = colour(hex);
  return vec3(c.r, c.g, c.b);
};

const AROUND = 12;

/** One log's surface: rings along it, round each ring, with a cap at each end. */
function addLog(l: LogSpot, groundAt: (x: number, z: number) => number, seed: number, out: {
  pos: number[]; normal: number[]; uv: number[]; moss: number[]; cap: number[]; index: number[];
}): void {
  const rand = mulberry32(seed);
  const p = logPose(l, groundAt);
  const a = new THREE.Vector3(p.ax, p.ay, p.az);
  const b = new THREE.Vector3(p.bx, p.by, p.bz);
  const along = new THREE.Vector3().subVectors(b, a).normalize();
  const side = new THREE.Vector3(-along.z, 0, along.x).normalize();
  const up = new THREE.Vector3().crossVectors(side, along).normalize();
  if (up.y < 0) up.negate();
  const rings = Math.max(4, Math.round(l.length / 0.55)) + 1;
  const mossy = forestAt(l.x, l.z) * (0.45 + 0.55 * l.moss);
  // Bumps round the log, the same all along it (old bark ridges), and a slight wave along it.
  const bumps = Array.from({ length: AROUND }, () => 1 + (rand() - 0.5) * 0.08);
  const wave = rand() * 6;
  const centre = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const v = new THREE.Vector3();
  const ringStart: number[] = [];
  for (let i = 0; i < rings; i++) {
    const s = i / (rings - 1);
    const r = (p.ra + (p.rb - p.ra) * s) * (1 + 0.03 * Math.sin(s * 9 + wave));
    centre.lerpVectors(a, b, s);
    ringStart.push(out.pos.length / 3);
    for (let j = 0; j <= AROUND; j++) {
      const angle = (j / AROUND) * Math.PI * 2;
      dir.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
      v.copy(centre).addScaledVector(dir, r * bumps[j % AROUND]);
      out.pos.push(v.x, v.y, v.z);
      out.normal.push(dir.x, dir.y, dir.z);
      // The bark's pattern about 0.9 m round and 1.2 m along, whatever the log's size.
      out.uv.push((j / AROUND) * ((Math.PI * 2 * r) / 0.9), (s * l.length) / 1.2);
      out.moss.push(mossy);
      out.cap.push(0);
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < AROUND; j++) {
      const k = ringStart[i] + j;
      const n = ringStart[i + 1] + j;
      out.index.push(k, n, k + 1, k + 1, n, n + 1);
    }
  }
  // The ends: pale wood with rings, a little ragged where it broke.
  for (const [end, r, facing] of [[a, p.ra, -1], [b, p.rb, 1]] as const) {
    const middle = out.pos.length / 3;
    const n = along.clone().multiplyScalar(facing);
    out.pos.push(end.x + n.x * r * 0.15, end.y + n.y * r * 0.15, end.z + n.z * r * 0.15);
    out.normal.push(n.x, n.y, n.z);
    out.uv.push(0.5, 0.5);
    out.moss.push(0);
    out.cap.push(1);
    for (let j = 0; j <= AROUND; j++) {
      const angle = (j / AROUND) * Math.PI * 2;
      dir.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
      const ragged = (rand() - 0.3) * r * 0.25;
      v.copy(end).addScaledVector(dir, r * bumps[j % AROUND] * 0.97).addScaledVector(n, ragged);
      out.pos.push(v.x, v.y, v.z);
      out.normal.push(n.x, n.y, n.z);
      out.uv.push(0.5 + Math.cos(angle) * 0.5, 0.5 + Math.sin(angle) * 0.5);
      out.moss.push(0);
      out.cap.push(1);
    }
    for (let j = 0; j < AROUND; j++) {
      const k = middle + 1 + j;
      if (facing > 0) out.index.push(middle, k, k + 1);
      else out.index.push(middle, k + 1, k);
    }
  }
}

export function makeLogs(spots: readonly LogSpot[], groundAt: (x: number, z: number) => number): THREE.Mesh {
  const out = { pos: [] as number[], normal: [] as number[], uv: [] as number[], moss: [] as number[], cap: [] as number[], index: [] as number[] };
  spots.forEach((l, i) => addLog(l, groundAt, 9_311 + i * 97, out));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geo.setAttribute('moss', new THREE.Float32BufferAttribute(out.moss, 1));
  geo.setAttribute('cap', new THREE.Float32BufferAttribute(out.cap, 1));
  geo.setIndex(out.index);
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const cap = attribute('cap', 'float');
  const st = uv();
  // Bark: soft stripes along the log.
  const stripes = smoothstep(0.35, 0.65, mx_noise_float(st.mul(vec2(3.0, 0.6))).mul(0.5).add(0.5));
  const bark = rgb(LOOK.bark).mul(mix(0.82, 1.08, stripes));
  // Pale wood with clear rings, darker towards the bark.
  const across = length(st.sub(0.5)).mul(2);
  const rings = smoothstep(0.55, 0.75, fract(across.mul(4.5)));
  const wood = rgb(LOOK.wood).mul(mix(1.0, 0.82, rings)).mul(mix(1.0, 0.7, smoothstep(0.78, 1.0, across)));
  // Moss along the top, in patches.
  const patches = smoothstep(0.35, 0.75, mx_noise_float(positionWorld.mul(1.7)).mul(0.5).add(0.5));
  const top = smoothstep(0.05, 0.65, normalWorld.y);
  const moss = attribute('moss', 'float').mul(top).mul(mix(0.55, 1.0, patches)).mul(float(1).sub(cap));
  const mossColour = rgb(LOOK.moss).mul(mix(0.85, 1.12, patches));
  mat.colorNode = mix(mix(bark, mossColour, moss), wood, cap);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'logs';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
