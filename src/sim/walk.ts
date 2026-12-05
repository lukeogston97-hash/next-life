// How a person moves: walking speeds, not walking through trees and rocks, and the edge of the world.
// Plain TypeScript, so the server can check moves with the same rules later.
import { WORLD_HALF, heightAt } from './land';

/** Something solid on the ground: a tree trunk or a rock, as a circle. */
export interface Solid {
  x: number;
  z: number;
  r: number;
}

/** Ground a person can't walk into, such as deep water: moves a point back out, with the way out. */
export interface Barrier {
  push(x: number, z: number): { x: number; z: number; nx: number; nz: number } | null;
}

export interface Walker {
  x: number;
  z: number;
  /** Velocity, metres a second. */
  vx: number;
  vz: number;
}

export const WALK = {
  /** A steady walk and a run, metres a second. */
  walkSpeed: 1.4,
  runSpeed: 3.6,
  /** How wide a person is: half their shoulder width. */
  radius: 0.3,
  /** How quickly they reach the speed they want (higher is snappier). */
  ease: 9,
  /** How close to the edge of the world they can go. */
  edgeMargin: 0.5,
};

/**
 * Moves a person on for dt seconds. (wantX, wantZ) is the direction they want to go in the world,
 * up to length 1 for full speed (a joystick pushed halfway is half speed).
 */
export function walkStep(
  w: Walker,
  wantX: number,
  wantZ: number,
  run: boolean,
  dt: number,
  solids: readonly Solid[],
  barriers: readonly Barrier[] = [],
): Walker {
  const len = Math.hypot(wantX, wantZ);
  const top = run ? WALK.runSpeed : WALK.walkSpeed;
  const k = len > 1 ? top / len : top;
  const t = 1 - Math.exp(-WALK.ease * dt);
  let vx = w.vx + (wantX * k - w.vx) * t;
  let vz = w.vz + (wantZ * k - w.vz) * t;
  let x = w.x + vx * dt;
  let z = w.z + vz * dt;

  // Slide round anything solid. Two passes settle the corner between two things.
  for (let pass = 0; pass < 2; pass++) {
    for (const s of solids) {
      const dx = x - s.x;
      const dz = z - s.z;
      const min = s.r + WALK.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-6;
      const nx = dx / d;
      const nz = dz / d;
      x = s.x + nx * min;
      z = s.z + nz * min;
      const into = vx * nx + vz * nz;
      if (into < 0) {
        vx -= into * nx;
        vz -= into * nz;
      }
    }
  }

  // Deep water and the like.
  for (const b of barriers) {
    const hit = b.push(x, z);
    if (!hit) continue;
    x = hit.x;
    z = hit.z;
    const into = vx * hit.nx + vz * hit.nz;
    if (into < 0) {
      vx -= into * hit.nx;
      vz -= into * hit.nz;
    }
  }

  // The edge of the world.
  const lim = WORLD_HALF - WALK.edgeMargin;
  if (x < -lim || x > lim) {
    x = Math.max(-lim, Math.min(lim, x));
    vx = 0;
  }
  if (z < -lim || z > lim) {
    z = Math.max(-lim, Math.min(lim, z));
    vz = 0;
  }
  return { x, z, vx, vz };
}

/** Where a person's feet are: the ground under them. */
export function feetHeight(x: number, z: number): number {
  return heightAt(x, z);
}
