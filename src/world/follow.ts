// The camera while playing, like Pocket Life's: it looks at your person from behind and above and follows
// them as they walk. Drag to turn it round them, pinch (or the mouse wheel) to come closer or go further,
// two fingers twisting turn it too. On a computer W A S D slide it away to look round (it glides back
// when your person sets off), Q and E turn it round, R and F tilt it.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WORLD_HALF } from '../sim/land';

/** Keys held for the camera: each -1, 0 or 1. */
export interface CameraKeys {
  /** W and S: slide ahead or back. A and D: slide left or right. */
  ahead: number;
  right: number;
  /** Q and E: turn round. R and F: tilt up or down. */
  turn: number;
  tilt: number;
}

export function noCameraKeys(): CameraKeys {
  return { ahead: 0, right: 0, turn: 0, tilt: 0 };
}

const deg = (d: number) => (d * Math.PI) / 180;
/** The camera looks at the point this far above the ground under your person (about their middle). */
const LOOK_UP = 1.1;
/** Where it starts: this far away, this far down from straight above (degrees). */
const START_DISTANCE = 7;
const START_TILT = 64;
/** Keys, as in Pocket Life: sliding goes faster the further away the camera is (metres a second for each
 *  metre away), turning and tilting in radians a second, all easing in and out. */
const SLIDE = 0.6;
const TURN = 1.5;
const TILT = 0.8;

export class FollowCamera {
  readonly controls: OrbitControls;
  readonly keys: CameraKeys = noCameraKeys();
  /** Slid away from your person by hand: it stays there until they set off. */
  private free = false;
  private readonly offset = new THREE.Vector3();
  private readonly spherical = new THREE.Spherical();
  /** How fast the keys are moving it now (eased towards what's held). */
  private turning = 0;
  private tilting = 0;
  private readonly sliding = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    const c = new OrbitControls(camera);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.enablePan = false;
    c.minDistance = 2.5;
    c.maxDistance = 30;
    c.minPolarAngle = deg(22);
    c.maxPolarAngle = deg(80);
    c.rotateSpeed = 0.6;
    c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
    // The right button opens the tap menu instead (src/ui/controls.ts).
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: null };
    c.enabled = false;
    this.controls = c;
  }

  /** Takes drags, pinches and the wheel from the element (the play screen). Returns a function that lets go. */
  attach(element: HTMLElement): () => void {
    this.controls.connect(element);
    this.controls.enabled = true;
    return () => {
      this.controls.enabled = false;
      this.controls.disconnect();
    };
  }

  /** Behind your person, who faces yaw (0 north, left positive), looking at them. */
  place(x: number, y: number, z: number, yaw: number): void {
    const target = this.controls.target.set(x, y + LOOK_UP, z);
    this.offset.setFromSpherical(this.spherical.set(START_DISTANCE, deg(START_TILT), yaw));
    this.camera.position.copy(target).add(this.offset);
    this.camera.lookAt(target);
    this.controls.update();
    this.free = false;
  }

  /**
   * Each frame while playing: the keys, following your person at x, y (their ground), z unless slid away,
   * and the drags. setOff: they've just started a walk (the camera comes back to them).
   */
  update(dt: number, x: number, y: number, z: number, setOff: boolean, groundAt: (x: number, z: number) => number): void {
    const target = this.controls.target;
    const cam = this.camera.position;
    const k = this.keys;
    if (setOff) this.free = false;

    // Q E turn round the person, R F tilt (R looks down from higher up, F comes down towards the horizon).
    const keyEase = Math.min(1, dt * 5);
    this.turning += (k.turn * TURN - this.turning) * keyEase;
    this.tilting += (k.tilt * TILT - this.tilting) * keyEase;
    if (!k.turn && Math.abs(this.turning) < 0.002) this.turning = 0;
    if (!k.tilt && Math.abs(this.tilting) < 0.002) this.tilting = 0;
    if (this.turning || this.tilting) {
      this.offset.copy(cam).sub(target);
      this.spherical.setFromVector3(this.offset);
      this.spherical.theta += this.turning * dt;
      this.spherical.phi = Math.min(this.controls.maxPolarAngle, Math.max(this.controls.minPolarAngle, this.spherical.phi - this.tilting * dt));
      cam.copy(target).add(this.offset.setFromSpherical(this.spherical));
    }

    // W A S D slide the camera (and where it looks) across the ground, the way it faces.
    this.offset.copy(target).sub(cam).setY(0).normalize();
    const pace = cam.distanceTo(target) * SLIDE;
    const wantX = (this.offset.x * k.ahead - this.offset.z * k.right) * pace;
    const wantZ = (this.offset.z * k.ahead + this.offset.x * k.right) * pace;
    this.sliding.x += (wantX - this.sliding.x) * Math.min(1, dt * 4);
    this.sliding.z += (wantZ - this.sliding.z) * Math.min(1, dt * 4);
    if (!k.ahead && !k.right && this.sliding.lengthSq() < 1e-4) this.sliding.set(0, 0, 0);
    if (k.ahead || k.right) this.free = true;
    const dx = this.sliding.x * dt;
    const dz = this.sliding.z * dt;
    // Otherwise it glides along after your person.
    const ease = 1 - Math.exp(-5 * dt);
    const lim = WORLD_HALF + 4;
    const tx = this.free ? Math.max(-lim, Math.min(lim, target.x + dx)) : target.x + (x - target.x) * ease;
    const tz = this.free ? Math.max(-lim, Math.min(lim, target.z + dz)) : target.z + (z - target.z) * ease;
    const ground = this.free ? groundAt(tx, tz) : y;
    const ty = target.y + (ground + LOOK_UP - target.y) * ease;
    cam.x += tx - target.x;
    cam.y += ty - target.y;
    cam.z += tz - target.z;
    target.set(tx, ty, tz);

    this.controls.update(dt);
    // Never under the ground.
    const floor = groundAt(cam.x, cam.z) + 0.4;
    if (cam.y < floor) {
      cam.y = floor;
      this.camera.lookAt(target);
    }
  }
}
