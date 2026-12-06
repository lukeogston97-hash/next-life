// You, in the world: walking with the rules in src/sim/walk.ts, seen in first or third person.
// Controls write into a PlayInput (src/ui/controls.ts); the world reads it each frame.
import * as THREE from 'three/webgpu';
import { pondBarrier } from '../sim/land';
import { type Solid, type Walker, WALK, feetHeight, walkStep } from '../sim/walk';
import type { Person } from './people/person';

export type View = 'first' | 'third';

/** What the controls ask for. Turning builds up between frames and is used up each frame. */
export interface PlayInput {
  /** -1 (left) to 1 (right). */
  strafe: number;
  /** -1 (back) to 1 (forward). */
  forward: number;
  run: boolean;
  /** Turning asked for since the last frame, in radians: right and down are positive. */
  turnYaw: number;
  turnPitch: number;
}

export function makePlayInput(): PlayInput {
  return { strafe: 0, forward: 0, run: false, turnYaw: 0, turnPitch: 0 };
}

const PITCH_FIRST: [number, number] = [-1.35, 1.35];
const PITCH_THIRD: [number, number] = [-1.0, 0.4];
const BEHIND = 3.1;

export class Player {
  readonly root = new THREE.Group();
  view: View = 'third';
  /** Which way the view faces: 0 is north (-Z), turning left is positive. */
  yaw = 0;
  pitch = -0.12;
  /** False while too tired to run (the server says the same). */
  canRun = true;
  /** The height of the ground where it's drawn (src/world/terrain.ts, drawnGround), for standing on. */
  ground: (x: number, z: number) => number = feetHeight;
  private walker: Walker;
  private facing = 0;
  /** Standing in first person, the body is turning round to where you look. */
  private turning = false;
  private target = new THREE.Vector3();
  private person: Person | null = null;

  constructor(x: number, z: number, yaw: number) {
    this.walker = { x, z, vx: 0, vz: 0 };
    this.yaw = this.facing = yaw;
    this.root.name = 'you';
    this.place();
  }

  /** Your body. */
  setPerson(person: Person | null): void {
    if (this.person) this.root.remove(this.person.root);
    this.person = person;
    if (person) {
      this.root.add(person.root);
      person.setSeenFromInside(this.view === 'first');
    }
  }

  /** Puts you somewhere (where the server says you are). */
  moveTo(x: number, z: number, yaw?: number): void {
    this.walker = { x, z, vx: 0, vz: 0 };
    if (yaw !== undefined) this.yaw = this.facing = yaw;
    this.place();
  }

  get position() {
    return { x: this.walker.x, z: this.walker.z };
  }

  /** Where your eyes are. */
  get eyes() {
    const { x, z } = this.walker;
    return { x, y: this.ground(x, z) + (this.person?.eyeHeight ?? 1.62), z };
  }

  /** How fast you're going, metres a second. */
  get speed(): number {
    return Math.hypot(this.walker.vx, this.walker.vz);
  }

  /** 0 standing, 1 walking, 2 running: what the server counts for your needs. */
  get gait(): number {
    const s = this.speed;
    return s < 0.15 ? 0 : s > (WALK.walkSpeed + WALK.runSpeed) / 2 ? 2 : 1;
  }

  /** Which way your body faces. */
  get facingYaw(): number {
    return this.facing;
  }

  setView(view: View) {
    this.view = view;
    // In first person you see your own body, all but the head the camera is in.
    this.person?.setSeenFromInside(view === 'first');
    const [lo, hi] = view === 'first' ? PITCH_FIRST : PITCH_THIRD;
    this.pitch = Math.min(hi, Math.max(lo, this.pitch));
  }

  update(input: PlayInput, dt: number, solids: readonly Solid[]) {
    this.yaw -= input.turnYaw;
    const [lo, hi] = this.view === 'first' ? PITCH_FIRST : PITCH_THIRD;
    this.pitch = Math.min(hi, Math.max(lo, this.pitch - input.turnPitch));
    input.turnYaw = 0;
    input.turnPitch = 0;

    // Forward is where the view faces, along the ground.
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const wantX = fx * input.forward + rx * input.strafe;
    const wantZ = fz * input.forward + rz * input.strafe;
    this.walker = walkStep(this.walker, wantX, wantZ, input.run && this.canRun, dt, solids, [pondBarrier]);

    // The body turns to face the way it's walking. Standing in first person, it turns to where you look
    // once that's well round to one side, as a person would.
    const speed = this.speed;
    if (speed > 0.15) {
      const want = Math.atan2(-this.walker.vx, -this.walker.vz);
      let d = want - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 10);
    } else if (this.view === 'first') {
      let d = this.yaw - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 0.7) this.turning = true;
      if (this.turning) {
        this.facing += d * Math.min(1, dt * 6);
        if (Math.abs(d) < 0.05) this.turning = false;
      }
    }
    this.place();
    this.person?.update(dt, speed, this.ground);
  }

  private place() {
    const { x, z } = this.walker;
    this.root.position.set(x, this.ground(x, z), z);
    this.root.rotation.y = this.facing;
  }

  placeCamera(cam: THREE.PerspectiveCamera, aspect: number) {
    const tall = aspect < 1;
    const { x, z } = this.walker;
    const ground = this.ground(x, z);
    const eye = this.person?.eyeHeight ?? 1.62;
    const height = this.person?.height ?? 1.75;
    if (this.view === 'first') {
      cam.fov = tall ? 78 : 70;
      // At the eyes. Looking down, the head tips forward, so the eyes come forward and a little down,
      // out over the chest: you see your body as you would.
      const down = Math.max(0, -Math.sin(this.pitch));
      const ahead = 0.08 + 0.2 * down;
      cam.position.set(x - Math.sin(this.yaw) * ahead, ground + eye - 0.06 * down, z - Math.cos(this.yaw) * ahead);
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    } else {
      cam.fov = tall ? 66 : 56;
      this.target.set(x, ground + height * 0.84, z);
      const cp = Math.cos(this.pitch);
      const dx = -Math.sin(this.yaw) * cp;
      const dy = Math.sin(this.pitch);
      const dz = -Math.cos(this.yaw) * cp;
      const back = BEHIND * (0.75 + 0.25 * (height / 1.75));
      const camX = x - dx * back;
      const camZ = z - dz * back;
      const camY = Math.max(this.target.y - dy * back, this.ground(camX, camZ) + 0.35);
      cam.position.set(camX, camY, camZ);
      cam.lookAt(this.target);
    }
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }
}
