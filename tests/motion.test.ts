// Checks how people move: feet stay planted on the ground while they carry weight (no sliding), they
// don't sink into it, and legs never stretch past their length. Runs the real movement code on real bodies.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { defaultLook, type Look } from '../src/sim/people';
import { parsePeople } from '../src/world/people/assets';
import { Motion } from '../src/world/people/motion';
import { fitBones, makeBones } from '../src/world/people/rig';
import { shapeFor } from '../src/world/people/shape';

const file = gunzipSync(readFileSync(new URL('../public/assets/people/people.nlp', import.meta.url)));
const data = parsePeople(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, {});

function makeBody(look: Look) {
  const bones = makeBones(data);
  const model = new THREE.Group();
  for (const r of bones.roots) model.add(r);
  const { rig } = fitBones(data, shapeFor(data, look), look, bones);
  return { model, bones: bones.byName, motion: new Motion(rig), height: rig.height };
}

interface Track {
  /** Each frame: where the heel and the ball of the foot are, in the world. */
  heel: THREE.Vector3[];
  toe: THREE.Vector3[];
}

/** Moves a body forward at a steady speed for a while, recording both feet in the world. */
function move(look: Look, speed: number, seconds: number, settle = 3) {
  const b = makeBody(look);
  const dt = 1 / 60;
  const feet: Record<'l' | 'r', Track> = { l: { heel: [], toe: [] }, r: { heel: [], toe: [] } };
  // The heel and the ball of each foot where they touch the ground, in the foot bone's own space.
  b.model.updateMatrixWorld(true);
  const soles = Object.fromEntries(
    (['l', 'r'] as const).map((side) => {
      const foot = b.bones.get(`foot_${side}`)!;
      const ball = b.bones.get(`ball_${side}`)!;
      const ankleY = foot.getWorldPosition(new THREE.Vector3()).y;
      return [side, [new THREE.Vector3(0, -ankleY, -0.35 * ball.position.z), new THREE.Vector3(ball.position.x, -ankleY, ball.position.z)]];
    }),
  ) as Record<'l' | 'r', THREE.Vector3[]>;
  let z = 0;
  const frames = Math.round((settle + seconds) / dt);
  let stretched = 0;
  for (let f = 0; f < frames; f++) {
    z += speed * dt;
    b.motion.update(dt, speed);
    b.model.position.z = z;
    b.model.updateMatrixWorld(true);
    if (f * dt < settle) continue;
    for (const side of ['l', 'r'] as const) {
      const foot = b.bones.get(`foot_${side}`)!;
      const [heel, toe] = soles[side].map((v) => foot.localToWorld(v.clone()));
      feet[side].heel.push(heel);
      feet[side].toe.push(toe);
    }
    stretched = Math.max(stretched, b.motion.stretch);
  }
  return { feet, dt, height: b.height, stretched };
}

/**
 * How fast a foot slides along the ground while it's down (metres a second): of the heel and the ball,
 * whichever is on the ground should stay still. Also how much of the time it's down, and the lowest it goes.
 */
function sliding(track: Track, dt: number): { slide: number; contact: number; sink: number } {
  const frames = track.heel.length;
  const low = (i: number) => Math.min(track.heel[i].y, track.toe[i].y);
  let ground = Infinity;
  for (let i = 0; i < frames; i++) ground = Math.min(ground, low(i));
  const speeds: number[] = [];
  const along = (p: THREE.Vector3[], i: number) => Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z) / dt;
  for (let i = 1; i < frames; i++) {
    const heelDown = track.heel[i].y < ground + 0.012 && track.heel[i - 1].y < ground + 0.012;
    const toeDown = track.toe[i].y < ground + 0.012 && track.toe[i - 1].y < ground + 0.012;
    if (!heelDown && !toeDown) continue;
    speeds.push(Math.min(heelDown ? along(track.heel, i) : Infinity, toeDown ? along(track.toe, i) : Infinity));
  }
  speeds.sort((p, q) => p - q);
  return { slide: speeds[Math.floor(speeds.length * 0.9)] ?? 0, contact: speeds.length / frames, sink: ground };
}

describe('moving', () => {
  for (const [name, look] of [
    ['a woman of 25', defaultLook('female')],
    ['a tall man of 60', { ...defaultLook('male'), age: 60, height: 195, weight: 95 }],
    ['a short woman of 18', { ...defaultLook('female'), age: 18, height: 150, weight: 48 }],
  ] as [string, Look][]) {
    it(`${name}: walking, feet stay planted while down`, () => {
      const run = move(look, 1.4, 4);
      for (const side of ['l', 'r'] as const) {
        const s = sliding(run.feet[side], run.dt);
        expect(s.contact).toBeGreaterThan(0.4);
        expect(s.slide / 1.4).toBeLessThan(0.12);
        expect(Math.abs(s.sink)).toBeLessThan(0.02);
        expect(run.stretched).toBeLessThan(0.002);
      }
    });
    it(`${name}: running, feet stay planted while down`, () => {
      const run = move(look, 3.6, 4);
      for (const side of ['l', 'r'] as const) {
        const s = sliding(run.feet[side], run.dt);
        expect(s.contact).toBeGreaterThan(0.2);
        expect(s.slide / 3.6).toBeLessThan(0.12);
        expect(Math.abs(s.sink)).toBeLessThan(0.02);
        expect(run.stretched).toBeLessThan(0.002);
      }
    });
  }
});
