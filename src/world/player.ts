// You, in the world: your person walks where you send them (tap to walk, like Pocket Life), along a path
// round trees, rocks and logs (src/sim/paths.ts), with the walking rules in src/sim/walk.ts. The camera
// that follows them is in src/world/follow.ts.
import * as THREE from 'three/webgpu';
import { pondBarrier } from '../sim/land';
import type { Point } from '../sim/paths';
import { type Solid, type Walker, feetHeight, walkStep } from '../sim/walk';
import type { Person } from './people/person';

/** How close to a corner of the path counts as there, and to its end. */
const CORNER = 0.35;
const ARRIVE = 0.12;

export class Player {
  readonly root = new THREE.Group();
  /** The height of the ground where it's drawn (src/world/terrain.ts, drawnGround), for standing on. */
  ground: (x: number, z: number) => number = feetHeight;
  private walker: Walker;
  private facing = 0;
  private person: Person | null = null;
  /** Where they're walking: the corners still to reach, the last where they stop. */
  private path: Point[] = [];
  /** Stop once this close to the end of the path (metres). */
  private stopWithin = ARRIVE;
  private arrived: ((reached: boolean) => void) | null = null;
  /** For noticing being stuck: where they were a moment ago, and how long they've hardly moved. */
  private lastSpot = { x: 0, z: 0 };
  private stuckFor = 0;

  constructor(x: number, z: number, yaw: number) {
    this.walker = { x, z, vx: 0, vz: 0 };
    this.facing = yaw;
    this.root.name = 'you';
    this.place();
  }

  /** Your body. */
  setPerson(person: Person | null): void {
    if (this.person) this.root.remove(this.person.root);
    this.person = person;
    if (person) this.root.add(person.root);
  }

  /** Puts you somewhere (where the server says you are), standing still. */
  moveTo(x: number, z: number, yaw?: number): void {
    this.walker = { x, z, vx: 0, vz: 0 };
    if (yaw !== undefined) this.facing = yaw;
    this.stop();
    this.place();
  }

  /**
   * Walks the path (corners, the last where to stop), stopping once within stopWithin metres of its end.
   * done says whether they got there; a new walk, or stopping, ends the old one first (not reached).
   */
  walk(path: Point[], stopWithin = ARRIVE, done?: (reached: boolean) => void): void {
    this.stop();
    this.path = path.slice();
    this.stopWithin = Math.max(ARRIVE, stopWithin);
    this.arrived = done ?? null;
    this.lastSpot = { x: this.walker.x, z: this.walker.z };
    this.stuckFor = 0;
    if (this.path.length === 0) this.finish(true);
  }

  /** Stops walking (where they are). */
  stop(): void {
    this.path = [];
    this.finish(false);
  }

  private finish(reached: boolean): void {
    const done = this.arrived;
    this.arrived = null;
    this.path = [];
    done?.(reached);
  }

  get position() {
    return { x: this.walker.x, z: this.walker.z };
  }

  /** Where your eyes are. */
  get eyes() {
    const { x, z } = this.walker;
    return { x, y: this.ground(x, z) + (this.person?.eyeHeight ?? 1.62), z };
  }

  /** Your person's height, for the camera. */
  get height(): number {
    return this.person?.height ?? 1.75;
  }

  get walking(): boolean {
    return this.path.length > 0;
  }

  /** How fast you're going, metres a second. */
  get speed(): number {
    return Math.hypot(this.walker.vx, this.walker.vz);
  }

  /** 0 standing, 1 walking: what the server counts for your needs. */
  get gait(): number {
    return this.speed < 0.15 ? 0 : 1;
  }

  /** Which way your body faces. */
  get facingYaw(): number {
    return this.facing;
  }

  update(dt: number, solids: readonly Solid[]) {
    let wantX = 0;
    let wantZ = 0;
    if (this.path.length > 0) {
      const { x, z } = this.walker;
      // Past corners that are reached, on to the next.
      while (this.path.length > 1 && Math.hypot(this.path[0].x - x, this.path[0].z - z) < CORNER) this.path.shift();
      const next = this.path[0];
      const left = Math.hypot(next.x - x, next.z - z);
      if (this.path.length === 1 && left <= this.stopWithin) this.finish(true);
      else {
        // Full speed, easing off over the last half metre.
        const pace = this.path.length === 1 ? Math.min(1, (left - this.stopWithin) / 0.5 + 0.25) : 1;
        wantX = ((next.x - x) / left) * pace;
        wantZ = ((next.z - z) / left) * pace;
      }
    }
    this.walker = walkStep(this.walker, wantX, wantZ, dt, solids, [pondBarrier]);

    // Stuck (something in the way that the path didn't know about, or another person): give up.
    if (this.path.length > 0) {
      const moved = Math.hypot(this.walker.x - this.lastSpot.x, this.walker.z - this.lastSpot.z);
      if (moved > 0.25) {
        this.lastSpot = { x: this.walker.x, z: this.walker.z };
        this.stuckFor = 0;
      } else if ((this.stuckFor += dt) > 1.5) this.finish(false);
    }

    // The body turns to face the way it's walking.
    if (this.speed > 0.15) {
      const want = Math.atan2(-this.walker.vx, -this.walker.vz);
      let d = want - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 8);
    }
    this.place();
    this.person?.update(dt, this.speed, this.ground);
  }

  private place() {
    const { x, z } = this.walker;
    this.root.position.set(x, this.ground(x, z), z);
    this.root.rotation.y = this.facing;
  }
}
