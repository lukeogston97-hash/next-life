// How people move: standing, walking and running, worked out each frame rather than recorded, so it fits
// every body and costs almost nothing. Each foot follows a path along the ground: planted while it takes
// the weight, rolling from heel to toe, then lifted and swung forward to land again. The knees bend to
// reach the feet (two-bone IK) and the hips ride as high as the legs allow, which gives the natural rise
// and fall of a walk. The skeleton's bones all start lined up with the model (x to the person's left,
// y up, z forward), so every joint turns round plain axes. Numbers to change are in WALK and RUN.
import * as THREE from 'three/webgpu';

const TAU = Math.PI * 2;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/**
 * How each gait looks, for a person 1.75 m tall (lengths grow and shrink with the body). Lengths are
 * metres, angles radians, and timings shares of a step cycle (two steps) or of a foot's time down.
 */
const WALK = {
  /** The speed the rest is for (metres a second): slower steps are shorter, faster ones longer. */
  speed: 1.4,
  /** Ground covered in a cycle: two steps. */
  stride: 1.42,
  /** Share of the cycle each foot is down. */
  down: 0.62,
  /** Where a foot lands: this share of its time down ahead of the hips. */
  ahead: 0.37,
  /** How high a foot lifts mid-step, and where it's highest (1 is mid-step, less is earlier). */
  lift: 0.06,
  liftPeak: 0.6,
  /** Toes up as the heel lands; heel up as the foot pushes off, rolling over the ball of the foot
   *  (as far as ballRoll) and then the toe tips. */
  heel: 0.24,
  toe: 1.15,
  ballRoll: 0.8,
  /** Shares of the time down: when the foot is flat, when the heel starts to lift, and when the foot
   *  stops holding the body up as it pushes off. */
  flatBy: 0.16,
  heelUp: 0.58,
  unload: 0.8,
  /** How straight a leg is as it lands; how much it gives as it takes the weight, and through its time down. */
  reach: 0.997,
  load: 0.012,
  give: 0,
  /** How far apart the feet go, as a share of hip width. */
  width: 0.8,
  /** Hips: over the foot that's down, dipping on the lifted side, turning with the leg that's forward. */
  sway: 0.022,
  roll: 0.05,
  turn: 0.09,
  /** The body's forward lean, and how much lower the hips ride. */
  lean: 0.035,
  crouch: 0,
  /** How much of the rise and fall the legs allow the hips use (less looks springier but more crouched). */
  bob: 0.9,
  /** Arms: swing, elbow bend, and extra elbow bend as an arm swings forward. */
  arm: 0.3,
  elbow: 0.2,
  elbowSwing: 0.2,
};
const RUN: typeof WALK = {
  speed: 3.6,
  stride: 2.6,
  down: 0.36,
  ahead: 0.3,
  lift: 0.3,
  liftPeak: 0.66,
  heel: 0.08,
  toe: 1.05,
  ballRoll: 0.7,
  flatBy: 0.12,
  heelUp: 0.4,
  unload: 0.82,
  reach: 0.985,
  load: 0,
  give: 0.05,
  width: 0.45,
  sway: 0.01,
  roll: 0.03,
  turn: 0.13,
  lean: 0.17,
  crouch: 0.03,
  bob: 0.55,
  arm: 0.5,
  elbow: 1.2,
  elbowSwing: 0.1,
};

/** Standing still: feet about hip width apart, knees soft. */
const STAND = { width: 1.05, reach: 0.995 };

/** A smooth step from 0 to 1 as x goes from a to b. */
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The smaller of a and b, with the corner rounded off over about k. */
const softMin = (a: number, b: number, k: number) => Math.min(a, b) - k * Math.log1p(Math.exp(-Math.abs(a - b) / k));

export interface MotionRig {
  bones: Map<string, THREE.Bone>;
  /** How far each upper arm turns down from the model's arms-out pose to hang at the sides (+ for the right). */
  lowerLeft: number;
  lowerRight: number;
  /** How far the model's forearms bend forward at rest (radians), undone so arms can hang straight. */
  bendLeft: number;
  bendRight: number;
  height: number;
  /** The pelvis bone's rest position, which moves as they walk. */
  pelvisRest: THREE.Vector3;
}

/** The height of the ground at a point in the model's space, relative to where the person stands. */
export type Ground = (x: number, z: number) => number;

/** One leg's measurements at rest, in the model's space. */
interface Leg {
  side: 'l' | 'r';
  /** +1 for the left leg, -1 for the right. */
  sign: number;
  thigh: THREE.Bone;
  calf: THREE.Bone;
  foot: THREE.Bone;
  ball: THREE.Bone;
  /** The hip joint, from the pelvis bone's joint. */
  hip: THREE.Vector3;
  /** Thigh and shin lengths. */
  upper: number;
  lower: number;
  /** Which way the thigh and shin point at rest, and the knee's hinge for each. */
  thighDir: THREE.Vector3;
  calfDir: THREE.Vector3;
  thighHinge: THREE.Vector3;
  calfHinge: THREE.Vector3;
  /** The ankle at rest (feet flat on the ground), and where the heel, the ball of the foot and the toe
   *  tips touch the ground, from the ankle. */
  ankle: THREE.Vector3;
  heel: THREE.Vector3;
  toe: THREE.Vector3;
  tip: THREE.Vector3;
}

/** One hand's measurements at rest: which way each finger bends to close towards the palm. */
interface Hand {
  side: 'l' | 'r';
  sign: number;
  fingers: { bones: string[]; bend: THREE.Vector3; share: number }[];
  /** The thumb: turning in towards the first finger, and bending towards the palm. */
  thumb: { bones: string[]; fold: THREE.Vector3; bend: THREE.Vector3 };
}

/** Where a leg wants its foot this frame. */
interface FootPlan {
  ankle: THREE.Vector3;
  /** Foot pitch: + is heel up (toes down), - is toes up. */
  pitch: number;
  /** Toes bent up from the foot (as the heel lifts with the toes still down). */
  toes: number;
  /** How straight the leg may get this frame, and whether the foot is down. */
  reach: number;
  down: boolean;
  /** How much this leg holds the hips up: 1 while down, easing in as a lifted foot comes in to land. */
  carry: number;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const world = new Map<string, THREE.Quaternion>();

export class Motion {
  private phase = Math.random();
  private time = Math.random() * 100;
  private moving = 0;
  private running = 0;
  private legs: Leg[];
  private hands: Hand[];
  private pelvisY: number | null = null;
  /** The most a leg was asked to stretch past its length in the last update (for the checks). */
  stretch = 0;

  constructor(private rig: MotionRig) {
    this.legs = (['l', 'r'] as const).map((side) => this.measureLeg(side));
    this.hands = (['l', 'r'] as const).map((side) => this.measureHand(side));
  }

  /**
   * Moves the bones on: speed is how fast the person is going, in metres a second. ground, if given,
   * says how high the ground is under each foot, so feet sit on slopes.
   */
  update(dt: number, speed: number, ground?: Ground): void {
    const r = this.rig;
    this.time += dt;
    // Ease into and out of moving, so starting and stopping don't snap.
    const k = 1 - Math.exp(-dt * 8);
    this.moving += (smooth(0.05, 0.6, speed) - this.moving) * k;
    this.running += (smooth(2.0, 3.2, speed) - this.running) * k;
    const m = this.moving;
    const g = this.running;
    const mix = (key: keyof typeof WALK) => WALK[key] + (RUN[key] - WALK[key]) * g;
    const size = r.height / 1.75;

    // Steps: shorter and slower when going slowly. One cycle covers `stride` metres.
    const pace = Math.min(1.25, Math.max(0.35, Math.pow(speed / mix('speed'), 0.6)));
    const stride = mix('stride') * size * pace;
    this.phase = (this.phase + (speed * dt) / stride) % 1;
    const p = this.phase;
    const t = this.time;
    world.clear();

    // Hips and feet for now: the hips over the foot that's down, dipping on the other side, turning with
    // the leg that's forward; each foot's place; and the highest the hips can be with the feet there.
    const now = this.hipsAt(p, t, stride, m, mix, size, ground);
    const { sway, roll, turn, lean, pelvisTurn, plans, hips } = now;

    // Through a step the hips rise and fall (about 4 cm walking). Following the legs' limit exactly, they
    // drop sharply each time a heel lands, which reads as a hop. So they follow a smooth wave from the
    // lowest they must go in a step up towards the highest they could, never above what the legs allow.
    const range = this.hipsRange(speed, t, stride, m, g, mix, size, ground, dt);
    const wave = 0.5 - 0.5 * Math.cos(2 * TAU * (p - range.lowAt));
    const want = range.low + (range.high - range.low) * mix('bob') * wave;
    const top = Math.min(now.top, want);
    // Down at once (a leg can't stretch), up smoothly (no jolts as one foot takes over from the other).
    this.pelvisY = this.pelvisY === null ? top : Math.min(top, this.pelvisY + (top - this.pelvisY) * (1 - Math.exp(-dt * 30)));
    const pelvis = r.bones.get('pelvis')!;
    pelvis.position.set(r.pelvisRest.x + sway, this.pelvisY, r.pelvisRest.z);
    this.setWorld('Root', 'pelvis', pelvisTurn);

    // Legs: reach each foot with the knee bending forward, then set the foot and toes.
    this.stretch = 0;
    this.legs.forEach((leg, i) => this.placeLeg(leg, plans[i], hips[i].add(pelvis.position)));

    // Back and head: lean into a run, turn against the hips, breathe when still, glance about now and then.
    const breathe = 0.014 * Math.sin((TAU * t) / 4.6) * (1 - m * 0.7);
    // The chest ends up turned a little the other way to the hips.
    const counter = -turn * 1.6;
    let spine = this.worldOf('pelvis');
    for (const [i, b] of ['spine_01', 'spine_02', 'spine_03'].entries()) {
      spine = mul(spine, rot(Y, counter / 3, X, lean * 0.22 + (i === 1 ? breathe : 0)));
      spine.multiply(q2.setFromAxisAngle(Z, -roll * 0.4));
      this.setWorld(i === 0 ? 'pelvis' : `spine_0${i}`, b, spine);
    }
    // The head stays level and looks ahead whatever the body does.
    const glance = 0.07 * Math.sin((TAU * t) / 11) * (1 - m) + 0.03 * Math.sin((TAU * t) / 3.7) * (1 - m);
    this.setWorld('spine_03', 'neck_01', rot(Y, glance * 0.5 + (turn + counter) * 0.3, X, lean * 0.2 + 0.02));
    this.setWorld('neck_01', 'head', rot(Y, glance, X, 0.01));

    // Arms hang at the sides and swing against the legs, a moment behind them as a hanging arm does.
    // Elbows bend more on the forward swing, and much more running.
    for (const [hand, q, lower, rest] of [[this.hands[0], p, r.lowerLeft, r.bendLeft], [this.hands[1], (p + 0.5) % 1, r.lowerRight, r.bendRight]] as const) {
      const side = hand.side;
      // Forward is +, a little more forward than back.
      const along = -Math.cos(TAU * (q - 0.05));
      const swing = mix('arm') * (along + 0.2 * Math.max(0, along)) * m * Math.min(1, pace * 1.2) + 0.02 * Math.sin((TAU * t) / 4.6 + hand.sign);
      const elbow = 0.2 + (mix('elbow') - 0.2) * m + mix('elbowSwing') * Math.max(0, swing) * m;
      const chest = this.worldOf('spine_03');
      this.setWorld('spine_03', `clavicle_${side}`, chest);
      this.setWorld(`clavicle_${side}`, `upperarm_${side}`, mul(chest, mul(rot(X, -swing), rot(Z, lower))));
      const fore = mul(chest, mul(rot(X, -swing - elbow + rest), rot(Z, lower)));
      this.setWorld(`upperarm_${side}`, `lowerarm_${side}`, fore);
      // The wrist straight, the hand hanging in line with the forearm.
      this.setWorld(`lowerarm_${side}`, `hand_${side}`, mul(fore, rot(Z, 0.08 * hand.sign)));
      // A relaxed hand: fingers gently curled (a little more towards the little finger), the thumb resting
      // by the first finger. Curled more into a loose fist when running.
      const handWorld = this.worldOf(`hand_${side}`);
      const curl = [0.28 + 0.5 * g, 0.42 + 0.65 * g, 0.26 + 0.4 * g];
      for (const f of hand.fingers) {
        let w = handWorld;
        let parent = `hand_${side}`;
        f.bones.forEach((name, j) => {
          w = mul(w, q2.setFromAxisAngle(f.bend, curl[j] * f.share));
          this.setWorld(parent, name, w);
          parent = name;
        });
      }
      const [t1, t2, t3] = hand.thumb.bones;
      const thumb = mul(handWorld, q2.setFromAxisAngle(hand.thumb.fold, 0.22 + 0.25 * g));
      this.setWorld(`hand_${side}`, t1, thumb);
      const thumb2 = mul(thumb, q2.setFromAxisAngle(hand.thumb.bend, 0.18 + 0.3 * g));
      this.setWorld(t1, t2, thumb2);
      this.setWorld(t2, t3, mul(thumb2, q2.setFromAxisAngle(hand.thumb.bend, 0.22 + 0.3 * g)));
    }
  }

  /** The hips' turn and the feet at a point p in the cycle, and the highest the hips can be then. */
  private hipsAt(p: number, t: number, stride: number, m: number, mix: (k: keyof typeof WALK) => number, size: number, ground?: Ground) {
    const r = this.rig;
    const sway = mix('sway') * size * Math.sin(TAU * p) * m + 0.006 * Math.sin((TAU * t) / 6.5) * (1 - m);
    const roll = mix('roll') * Math.sin(TAU * p) * m;
    const turn = -mix('turn') * Math.cos(TAU * p) * m;
    const lean = mix('lean') * m;
    const pelvisTurn = rot(Y, turn, Z, roll).multiply(q2.setFromAxisAngle(X, lean * 0.35));
    const plans = this.legs.map((leg, i) => this.planFoot(leg, (p + i * 0.5) % 1, stride * m, m, mix, size, ground));
    const hips = this.legs.map((leg) => leg.hip.clone().applyQuaternion(pelvisTurn));
    const limits = this.legs.map((leg, i) => {
      const plan = plans[i];
      const hip = hips[i];
      const across = Math.hypot(plan.ankle.x - (r.pelvisRest.x + sway + hip.x), plan.ankle.z - (r.pelvisRest.z + hip.z));
      const reach = (leg.upper + leg.lower) * plan.reach;
      const up = Math.sqrt(Math.max(0, reach * reach - across * across));
      // A lifted leg doesn't hold the hips down (its foot just comes up a little sooner).
      return plan.ankle.y + up - hip.y + (1 - plan.carry) * 0.5;
    });
    const top = Math.min(r.pelvisRest.y - mix('crouch') * size * m, softMin(limits[0], limits[1], 0.012 * size));
    return { sway, roll, turn, lean, pelvisTurn, plans, hips, top };
  }

  private range = { low: 0, high: 0, lowAt: 0, speed: -1, m: -1, g: -1, age: 0 };

  /**
   * The lowest and highest the hips can be through a step, and where in the cycle the lowest comes:
   * worked out from a few points round the cycle, again only when the gait changes (or every half second,
   * as the ground under them changes).
   */
  private hipsRange(speed: number, t: number, stride: number, m: number, g: number, mix: (k: keyof typeof WALK) => number, size: number, ground: Ground | undefined, dt: number) {
    const c = this.range;
    c.age += dt;
    if (c.age < 0.5 && Math.abs(speed - c.speed) < 0.05 && Math.abs(m - c.m) < 0.03 && Math.abs(g - c.g) < 0.03) return c;
    let low = Infinity;
    let high = -Infinity;
    let lowAt = 0;
    const samples = 24;
    for (let i = 0; i < samples; i++) {
      const at = i / samples;
      const top = this.hipsAt(at, t, stride, m, mix, size, ground).top;
      if (top < low) {
        low = top;
        lowAt = at;
      }
      high = Math.max(high, top);
    }
    // A little under the lowest found, as the true lowest can fall between the points looked at.
    Object.assign(c, { low: low - 0.004 * size, high, lowAt, speed, m, g, age: 0 });
    return c;
  }

  /**
   * Where a foot goes at q, its own place in the cycle (0 is its heel landing). While down it stays put on
   * the ground (moving back under the body exactly as fast as the body goes forward), rolling from heel
   * to toe; then it lifts, swings forward and reaches out to land.
   */
  private planFoot(leg: Leg, q: number, stride: number, m: number, mix: (k: keyof typeof WALK) => number, size: number, ground?: Ground): FootPlan {
    const down = mix('down');
    const ahead = mix('ahead');
    const heel = mix('heel') * m;
    const toe = mix('toe') * m;
    const roll = mix('ballRoll');
    const width = STAND.width + (mix('width') - STAND.width) * m;
    const x = leg.hip.x * width;
    let z: number;
    let pitch: number;
    let toes: number;
    let reach: number;
    let carry: number;
    // Where the ankle is above the ground (raised as the foot rolls, or lifted as it swings).
    const raise = new THREE.Vector3();
    const isDown = q < down;
    if (isDown) {
      const s = q / down;
      // Planted: the foot moves back under the hips as fast as the body moves on.
      z = down * stride * (ahead - s);
      pitch = -heel * (1 - smooth(0, mix('flatBy'), s)) + toe * Math.pow(smooth(mix('heelUp'), 1, s), 1.4);
      raise.copy(this.rolled(leg, pitch, roll));
      // Toes flat on the ground as the heel lifts, then lifting at the very end, rolling over their tips.
      toes = pitch <= 0 ? 0 : Math.max(0, pitch - roll) - pitch;
      // Straight as it lands, bending a little as it takes the weight (much more when running).
      const give = mix('give') * Math.sin(Math.PI * s) + mix('load') * Math.exp(-(((s - 0.15) / 0.1) ** 2));
      reach = STAND.reach + (mix('reach') - give - STAND.reach) * m;
      // By the time a foot pushes off, the weight has gone onto the other one (or into the air).
      carry = 1 - m * smooth(mix('unload'), 1, s);
    } else {
      const s = (q - down) / (1 - down);
      // Swinging forward from where it left the ground to where it lands, easing out of the push-off and
      // reaching out a little before settling to land.
      const z0 = down * stride * (ahead - 1);
      const z1 = down * stride * ahead;
      z = hermite(z0, -0.25 * (1 - down) * stride, z1, -(1 - down) * stride, s);
      pitch = toe * (1 - smooth(0, 0.45, s)) - heel * smooth(0.55, 1, s);
      toes = -Math.min(roll, toe) * (1 - smooth(0, 0.4, s)) + 0.08 * m * Math.sin(Math.PI * s);
      // In the air the lowest part of the foot (toes leaving, heel landing) is kept `lift` above the
      // ground, so toes never drag and the ankle's path joins up with the push-off and the landing.
      raise.copy(this.rolled(leg, pitch, roll));
      raise.y += mix('lift') * size * m * Math.sin(Math.PI * Math.pow(s, mix('liftPeak')));
      reach = STAND.reach + (mix('reach') - STAND.reach) * m;
      carry = Math.max(1 - m, smooth(0.72, 1, s));
    }
    const ankle = new THREE.Vector3(x, leg.ankle.y, leg.ankle.z + z).add(raise);
    if (ground) ankle.y += Math.max(-0.25, Math.min(0.25, ground(x, leg.ankle.z + z)));
    return { ankle, pitch, toes, reach, down: isDown, carry };
  }

  /**
   * How far the ankle moves from where it is with the foot flat, when the foot pitches while touching the
   * ground: rolled about the heel (toes up), the ball of the foot (heel up), or, at the end of a push-off,
   * the toe tips (with the toes turning up about them).
   */
  private rolled(leg: Leg, pitch: number, roll: number): THREE.Vector3 {
    const out = new THREE.Vector3();
    if (pitch < 0) return out.copy(leg.heel).sub(v3.copy(leg.heel).applyAxisAngle(X, pitch));
    if (pitch <= roll) return out.copy(leg.toe).sub(v3.copy(leg.toe).applyAxisAngle(X, pitch));
    out.copy(leg.tip).add(v3.subVectors(leg.toe, leg.tip).applyAxisAngle(X, pitch - roll));
    return out.sub(v3.copy(leg.toe).applyAxisAngle(X, pitch));
  }

  /** Bends the leg to reach its foot: hip and knee turn about the knee's hinge, so the knee points ahead. */
  private placeLeg(leg: Leg, plan: FootPlan, hip: THREE.Vector3): void {
    const a = leg.upper;
    const b = leg.lower;
    const to = v1.subVectors(plan.ankle, hip);
    let want = to.length();
    // A leg holding the body up always reaches its foot (the hips are kept low enough for that). One
    // that isn't never locks straight behind the body: its foot lifts off the ground a little instead.
    if (plan.carry >= 0.999) this.stretch = Math.max(this.stretch, want / (a + b) - 1);
    else {
      const most = (a + b) * 0.985;
      const across = Math.hypot(to.x, to.z);
      if (want > most && to.z < 0 && across < most) {
        to.y = -Math.sqrt(most * most - across * across);
        want = most;
      }
    }
    const d = Math.min(Math.max(want, Math.abs(a - b) + 1e-4), (a + b) * 0.9999);
    const dir = to.divideScalar(want || 1);
    // The leg bends in the plane holding the hip, the foot and a point straight ahead (turned out a touch).
    const ahead = v2.set(leg.sign * 0.08, 0, 1).normalize();
    const bendDir = ahead.addScaledVector(dir, -ahead.dot(dir)).normalize();
    const hinge = new THREE.Vector3().crossVectors(bendDir, dir).normalize();
    const cosHip = (a * a + d * d - b * b) / (2 * a * d);
    const hipAngle = Math.acos(Math.min(1, Math.max(-1, cosHip)));
    const knee = new THREE.Vector3().copy(hip).addScaledVector(dir, a * Math.cos(hipAngle)).addScaledVector(bendDir, a * Math.sin(hipAngle));
    const foot = new THREE.Vector3().copy(hip).addScaledVector(dir, d);
    const thighDir = new THREE.Vector3().subVectors(knee, hip).normalize();
    const calfDir = new THREE.Vector3().subVectors(foot, knee).normalize();
    this.setWorld('pelvis', leg.thigh.name, turnBetween(leg.thighDir, leg.thighHinge, thighDir, hinge));
    this.setWorld(leg.thigh.name, leg.calf.name, turnBetween(leg.calfDir, leg.calfHinge, calfDir, hinge));
    this.setWorld(leg.calf.name, leg.foot.name, rot(X, plan.pitch));
    this.setWorld(leg.foot.name, leg.ball.name, rot(X, plan.pitch + plan.toes));
  }

  /**
   * A hand's measurements, from where its bones sit at rest. The model's hands hang a little forward with
   * the palms in, so the ways the fingers bend are worked out from the knuckles rather than assumed.
   */
  private measureHand(side: 'l' | 'r'): Hand {
    const at = (name: string) => restPosition(this.rig.bones.get(`${name}_${side}`)!);
    const knuckles = at('pinky_01').sub(at('index_01')).normalize();
    const along = at('middle_02').sub(at('middle_01')).normalize();
    // The palm side: the side the thumb tip is on.
    const palm = new THREE.Vector3().crossVectors(knuckles, along).normalize();
    if (palm.dot(at('thumb_03').sub(at('middle_01'))) < 0) palm.negate();
    // Turning a finger about (finger x palm) moves its tip towards the palm.
    const bendFor = (from: THREE.Vector3, to: THREE.Vector3, towards: THREE.Vector3) =>
      new THREE.Vector3().crossVectors(to.clone().sub(from).normalize(), towards).normalize();
    const shares: Record<string, number> = { index: 0.8, middle: 1, ring: 1.1, pinky: 1.2 };
    const fingers = Object.entries(shares).map(([f, share]) => ({
      bones: ['01', '02', '03'].map((j) => `${f}_${j}_${side}`),
      bend: bendFor(at(`${f}_01`), at(`${f}_02`), palm),
      share,
    }));
    const t1 = at('thumb_01');
    const t2 = at('thumb_02');
    const toIndex = at('index_01').sub(t1).normalize();
    return {
      side,
      sign: side === 'l' ? 1 : -1,
      fingers,
      thumb: { bones: ['01', '02', '03'].map((j) => `thumb_${j}_${side}`), fold: bendFor(t1, t2, toIndex), bend: bendFor(t1, t2, palm) },
    };
  }

  /** A leg's measurements, from where its bones sit at rest. */
  private measureLeg(side: 'l' | 'r'): Leg {
    const bone = (name: string) => this.rig.bones.get(`${name}_${side}`)!;
    const thigh = bone('thigh');
    const calf = bone('calf');
    const foot = bone('foot');
    const ball = bone('ball');
    const hip = thigh.position.clone();
    const kneeAt = calf.position.clone();
    const ankleAt = foot.position.clone();
    const ballAt = ball.position.clone();
    const ankle = restPosition(foot);
    const thighHinge = X.clone().addScaledVector(kneeAt.clone().normalize(), -X.dot(kneeAt.clone().normalize())).normalize();
    const calfHinge = X.clone().addScaledVector(ankleAt.clone().normalize(), -X.dot(ankleAt.clone().normalize())).normalize();
    return {
      side,
      sign: side === 'l' ? 1 : -1,
      thigh,
      calf,
      foot,
      ball,
      hip,
      upper: kneeAt.length(),
      lower: ankleAt.length(),
      thighDir: kneeAt.clone().normalize(),
      calfDir: ankleAt.clone().normalize(),
      thighHinge,
      calfHinge,
      ankle,
      // The heel: on the ground, a third of the way from the ankle to the ball of the foot, behind it.
      heel: new THREE.Vector3(0, -ankle.y, -0.35 * ballAt.z),
      // The ball of the foot, where it meets the ground.
      toe: new THREE.Vector3(ballAt.x, -ankle.y, ballAt.z),
      // The toe tips, a little over half as far again.
      tip: new THREE.Vector3(ballAt.x, -ankle.y, ballAt.z * 1.6),
    };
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

/** Where a bone's joint is at rest, in the model's space. */
function restPosition(bone: THREE.Object3D): THREE.Vector3 {
  const out = new THREE.Vector3();
  for (let b: THREE.Object3D | null = bone; b && (b as THREE.Bone).isBone; b = b.parent) out.add(b.position);
  return out;
}

/** A point on a smooth curve from p0 to p1, leaving and arriving with the given speeds (s from 0 to 1). */
function hermite(p0: number, m0: number, p1: number, m1: number, s: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
}

/** The turn that takes a bone pointing `from` with its hinge `fromHinge` to point `to` with hinge `toHinge`. */
function turnBetween(from: THREE.Vector3, fromHinge: THREE.Vector3, to: THREE.Vector3, toHinge: THREE.Vector3): THREE.Quaternion {
  v3.crossVectors(from, fromHinge);
  m1.makeBasis(fromHinge, from, v3);
  v3.crossVectors(to, toHinge);
  m2.makeBasis(toHinge, to, v3);
  m2.multiply(m1.transpose());
  return new THREE.Quaternion().setFromRotationMatrix(m2);
}

/** A turn round one axis, then optionally a second turn round another. */
function rot(axis: THREE.Vector3, angle: number, axis2?: THREE.Vector3, angle2 = 0): THREE.Quaternion {
  const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  if (axis2) q.multiply(q2.setFromAxisAngle(axis2, angle2));
  return q;
}

function mul(a: THREE.Quaternion, b: THREE.Quaternion): THREE.Quaternion {
  return new THREE.Quaternion().multiplyQuaternions(a, b);
}
