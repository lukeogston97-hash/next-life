// How people move: standing, walking and running, made in code from a few angles rather than recorded,
// so it fits every body and costs almost nothing. The skeleton's bones all start lined up with the model
// (x to the person's left, y up, z forward), so each joint bends round a plain axis.
import * as THREE from 'three/webgpu';

const TAU = Math.PI * 2;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** How each gait looks: angles in radians, distances in metres. */
const WALK = { stride: 0.83, hip: 0.4, kneeStance: 0.22, kneeSwing: 1.05, toeOff: 0.55, bob: 0.022, sway: 0.022, lean: 0.035, pelvisTurn: 0.08, arm: 0.3, elbow: 0.14, elbowSwing: 0.16 };
const RUN = { stride: 1.3, hip: 0.72, kneeStance: 0.5, kneeSwing: 1.8, toeOff: 0.75, bob: 0.045, sway: 0.012, lean: 0.2, pelvisTurn: 0.12, arm: 0.5, elbow: 1.15, elbowSwing: 0.08 };

/** A smooth bump at c of width w on a loop of length 1. */
function bump(q: number, c: number, w: number): number {
  let d = q - c;
  d -= Math.round(d);
  return Math.exp(-(d * d) / (w * w));
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface MotionRig {
  bones: Map<string, THREE.Bone>;
  /** How far each upper arm turns down from the model's arms-out pose to hang at the sides (+ for the right). */
  lowerLeft: number;
  lowerRight: number;
  /** How far the model's forearms bend forward at rest (radians), undone so arms can hang straight. */
  bendLeft: number;
  bendRight: number;
  height: number;
  /** The pelvis bone's rest position, which moves up and down as they walk. */
  pelvisRest: THREE.Vector3;
}

const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const world = new Map<string, THREE.Quaternion>();

export class Motion {
  private phase = Math.random();
  private time = Math.random() * 100;
  private moving = 0;
  private running = 0;

  constructor(private rig: MotionRig) {}

  /** Moves the bones on: speed is how fast the person is going, in metres a second. */
  update(dt: number, speed: number): void {
    const r = this.rig;
    this.time += dt;
    // Ease into and out of moving, so starting and stopping don't snap.
    const k = 1 - Math.exp(-dt * 7);
    this.moving += (smooth(0.06, 0.9, speed) - this.moving) * k;
    this.running += (smooth(1.9, 3.3, speed) - this.running) * k;
    const m = this.moving;
    const g = this.running;
    const mixp = (key: keyof typeof WALK) => WALK[key] + (RUN[key] - WALK[key]) * g;
    const cycle = r.height * mixp('stride');
    this.phase = (this.phase + (speed * dt) / Math.max(0.5, cycle)) % 1;
    const p = this.phase;
    const t = this.time;
    world.clear();

    // Hips: down at each heel strike, over the standing leg, turning with the leg that's forward.
    const pelvis = r.bones.get('pelvis')!;
    const bob = -mixp('bob') * Math.cos(2 * TAU * p) * m - 0.03 * g * r.height * 0.5;
    const sway = mixp('sway') * Math.sin(TAU * p) * m + 0.006 * Math.sin((TAU * t) / 6.5) * (1 - m);
    pelvis.position.set(r.pelvisRest.x + sway, r.pelvisRest.y + bob, r.pelvisRest.z);
    const lean = mixp('lean') * m;
    const turn = -mixp('pelvisTurn') * Math.cos(TAU * p) * m;
    this.setWorld('Root', 'pelvis', rot(Y, turn, X, lean * 0.35));

    // Legs. q is each leg's own place in the cycle: 0 is the heel coming down in front.
    for (const [side, q] of [['l', p], ['r', (p + 0.5) % 1]] as const) {
      const hip = mixp('hip') * Math.cos(TAU * q) * m;
      const knee = (mixp('kneeStance') * bump(q, 0.1, 0.08) + mixp('kneeSwing') * bump(q, 0.7, 0.13)) * m + 0.04;
      // Where the foot points: toes up as the heel lands, down as it pushes off, level in between.
      const footPitch = (-0.22 * bump(q, 0.0, 0.07) + mixp('toeOff') * bump(q, 0.58, 0.07) - 0.08 * bump(q, 0.8, 0.12)) * m;
      const thighWorld = rot(X, -hip);
      this.setWorld('pelvis', `thigh_${side}`, thighWorld);
      this.setWorld(`thigh_${side}`, `calf_${side}`, mul(thighWorld, rot(X, knee)));
      this.setWorld(`calf_${side}`, `foot_${side}`, rot(X, footPitch));
      this.setWorld(`foot_${side}`, `ball_${side}`, mul(rot(X, footPitch), rot(X, -0.45 * bump(q, 0.57, 0.06) * m)));
    }

    // Back and head: lean into a run, turn against the hips, breathe when still, glance about now and then.
    const breathe = 0.014 * Math.sin((TAU * t) / 4.6) * (1 - m * 0.7);
    const counter = mixp('pelvisTurn') * Math.cos(TAU * p) * m * 0.55;
    let spine = this.worldOf('pelvis');
    for (const [i, b] of ['spine_01', 'spine_02', 'spine_03'].entries()) {
      spine = mul(spine, rot(Y, counter, X, lean * 0.22 + (i === 1 ? breathe : 0)));
      this.setWorld(i === 0 ? 'pelvis' : `spine_0${i}`, b, spine);
    }
    const glance = 0.07 * Math.sin((TAU * t) / 11) * (1 - m) + 0.03 * Math.sin((TAU * t) / 3.7) * (1 - m);
    this.setWorld('spine_03', 'neck_01', mul(this.worldOf('spine_03'), rot(Y, -counter * 0.8 + glance * 0.5, X, -lean * 0.45)));
    this.setWorld('neck_01', 'head', mul(this.worldOf('neck_01'), rot(Y, -counter * 0.5 + glance * 0.5, X, -lean * 0.3 + 0.02)));

    // Arms hang at the sides and swing against the legs; elbows bend more as they run.
    for (const [side, q, lower, sgn, rest] of [['l', p, r.lowerLeft, 1, r.bendLeft], ['r', (p + 0.5) % 1, r.lowerRight, -1, r.bendRight]] as const) {
      const swing = -mixp('arm') * Math.cos(TAU * q) * m + 0.02 * Math.sin((TAU * t) / 4.6 + sgn);
      const elbow = 0.18 + (mixp('elbow') - 0.18) * m + mixp('elbowSwing') * Math.max(0, swing) * m;
      this.setWorld(`spine_03`, `clavicle_${side}`, this.worldOf('spine_03'));
      const upper = mul(this.worldOf('spine_03'), mul(rot(X, -swing), rot(Z, lower)));
      this.setWorld(`clavicle_${side}`, `upperarm_${side}`, upper);
      const fore = mul(this.worldOf('spine_03'), mul(rot(X, -swing - elbow + rest), rot(Z, lower)));
      this.setWorld(`upperarm_${side}`, `lowerarm_${side}`, fore);
      this.setWorld(`lowerarm_${side}`, `hand_${side}`, mul(fore, rot(Z, -0.12 * sgn)));
      // Fingers loosely curled and drawn together, as a relaxed hand is. In the model's pose the palms
      // face down, so fingers close round the palm about z and come together about y.
      const curl = (0.3 + 0.3 * g) * -sgn;
      const together: Record<string, number> = { index: 0.12, middle: 0, ring: -0.06, pinky: -0.14 };
      for (const f of ['index', 'middle', 'ring', 'pinky']) {
        let w = mul(this.worldOf(`hand_${side}`), rot(Y, together[f] * sgn));
        let parent = `hand_${side}`;
        for (const j of ['01', '02', '03']) {
          w = mul(w, rot(Z, curl * (j === '01' ? 0.55 : 1)));
          this.setWorld(parent, `${f}_${j}_${side}`, w);
          parent = `${f}_${j}_${side}`;
        }
      }
    }
  }

  /** Turns a bone so it ends up facing a way in the model's space, given its parent's turn. */
  private setWorld(parent: string, name: string, want: THREE.Quaternion): void {
    const bone = this.rig.bones.get(name);
    if (!bone) return;
    const pw = this.worldOf(parent);
    bone.quaternion.copy(q1.copy(pw).invert().multiply(want));
    world.set(name, want.clone());
  }

  private worldOf(name: string): THREE.Quaternion {
    return world.get(name) ?? IDENTITY;
  }
}

const IDENTITY = new THREE.Quaternion();

/** A turn round one axis, then optionally a second turn round another. */
function rot(axis: THREE.Vector3, angle: number, axis2?: THREE.Vector3, angle2 = 0): THREE.Quaternion {
  const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  if (axis2) q.multiply(q2.setFromAxisAngle(axis2, angle2));
  return q;
}

function mul(a: THREE.Quaternion, b: THREE.Quaternion): THREE.Quaternion {
  return new THREE.Quaternion().multiplyQuaternions(a, b);
}
