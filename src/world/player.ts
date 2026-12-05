// Your person in the playable test: walking with the rules in src/sim/walk.ts, seen in first or
// third person. Controls write into a PlayInput (src/ui/controls.ts); the world reads it each frame.
import * as THREE from 'three/webgpu';
import { type Solid, type Walker, feetHeight, walkStep } from '../sim/walk';
import { makeStandInBody } from './body';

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

const EYE = 1.62;
const PITCH_FIRST: [number, number] = [-1.35, 1.35];
const PITCH_THIRD: [number, number] = [-1.0, 0.4];
const BEHIND = 3.3;

export class Player {
  readonly root = new THREE.Group();
  view: View = 'first';
  /** Which way the view faces: 0 is north (-Z), turning left is positive. */
  yaw = 0;
  pitch = -0.05;
  private body = makeStandInBody();
  private walker: Walker;
  private facing = 0;
  private target = new THREE.Vector3();

  constructor(x: number, z: number, yaw: number) {
    this.walker = { x, z, vx: 0, vz: 0 };
    this.yaw = this.facing = yaw;
    this.root.name = 'you';
    this.root.add(this.body.group);
    this.place();
  }

  get position() {
    return { x: this.walker.x, z: this.walker.z };
  }

  setView(view: View) {
    this.view = view;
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
    this.walker = walkStep(this.walker, wantX, wantZ, input.run, dt, solids);

    // The body turns to face the way it's walking.
    const speed = Math.hypot(this.walker.vx, this.walker.vz);
    if (speed > 0.15) {
      const want = Math.atan2(-this.walker.vx, -this.walker.vz);
      let d = want - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 10);
    }
    this.body.animate(speed, dt);
    this.place();
  }

  private place() {
    const { x, z } = this.walker;
    this.root.position.set(x, feetHeight(x, z), z);
    this.root.rotation.y = this.facing;
    this.root.visible = this.view === 'third';
  }

  placeCamera(cam: THREE.PerspectiveCamera, aspect: number) {
    const tall = aspect < 1;
    const { x, z } = this.walker;
    const ground = feetHeight(x, z);
    if (this.view === 'first') {
      cam.fov = tall ? 78 : 70;
      cam.position.set(x, ground + EYE, z);
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    } else {
      cam.fov = tall ? 68 : 58;
      this.target.set(x, ground + 1.45, z);
      const cp = Math.cos(this.pitch);
      const dx = -Math.sin(this.yaw) * cp;
      const dy = Math.sin(this.pitch);
      const dz = -Math.cos(this.yaw) * cp;
      const camX = x - dx * BEHIND;
      const camZ = z - dz * BEHIND;
      const camY = Math.max(this.target.y - dy * BEHIND, feetHeight(camX, camZ) + 0.35);
      cam.position.set(camX, camY, camZ);
      cam.lookAt(this.target);
    }
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }
}
