// A person in the world, in Next Life's own chunky, rounded style (Luke, 8 Dec 2026): a big head with a
// simple, friendly face, a round body, short arms and legs, and simple modern clothes (a T-shirt, shorts
// or long pants, and shoes). Made here in code from their look, so a look is all that travels
// (docs/design/people.md). One mesh per person, on a small skeleton (hips, body, head, eyes, arms, legs)
// that walks, breathes, looks about and blinks.
import * as THREE from 'three/webgpu';
import data from '../../../content/people.json';
import { EYES, HAIR_COLOURS, SKINS, bmiOf, type Look } from '../../sim/people';

export interface PersonOptions {
  /** Shadows cost a little: off on slow settings. */
  shadows: boolean;
}

/** Where everything goes on a body, in metres, worked out from a look. Plain numbers, for the checks. */
export interface BodyPlan {
  /** Height to the top of the head (hair can add a little). */
  height: number;
  /** The hip joints, where the legs swing from, and the shoulders, where the arms do. */
  hip: number;
  shoulder: number;
  /** The bottom of the head, where it turns. */
  neck: number;
  head: { y: number; r: number };
  /** Eye height. */
  eye: number;
  /** The body: half its width and depth, and where it starts and ends. */
  body: { rx: number; rz: number; bottom: number; top: number };
  /** Where the shirt stops and the shorts or pants start. */
  waist: number;
  arm: { x: number; length: number; r: number };
  leg: { x: number; r: number };
  /** How far forward older people lean, in radians. */
  stoop: number;
}

/** The body for a look: about three heads tall, rounder with weight, a little stooped when old. */
export function bodyPlan(look: Look, years = look.age): BodyPlan {
  const h = look.height / 100;
  const female = look.sex === 'female';
  const wide = 0.86 + Math.min(1, Math.max(0, (bmiOf(look) - 16) / 22)) * 0.5;
  const headR = h * 0.19;
  const headY = h - headR * 0.97;
  const neck = headY - headR * 0.8;
  const hip = h * 0.3;
  const rx = h * (female ? 0.148 : 0.158) * wide;
  const rz = h * 0.118 * (0.8 + 0.2 * wide);
  const armR = h * 0.04 * (0.92 + 0.12 * wide);
  return {
    height: h,
    hip,
    shoulder: neck - h * 0.055,
    neck,
    head: { y: headY, r: headR },
    eye: headY + headR * 0.04,
    body: { rx, rz, bottom: hip - h * 0.055, top: neck + headR * 0.3 },
    waist: hip + h * 0.055,
    arm: { x: rx * 0.9 + armR * 0.6, length: h * 0.24, r: armR },
    leg: { x: rx * 0.46, r: h * 0.052 * (0.92 + 0.14 * wide) },
    stoop: Math.max(0, Math.min(1, (years - 55) / 25)) * 0.09,
  };
}

/** A small, steady number from a look, for picking clothes (the same for as long as the look is). */
function lookSeed(look: Look): number {
  const key = `${look.sex}|${look.skin}|${look.hair}|${look.hairColour}|${look.eyes}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The clothes a look wears: colours from content/people.json (clothes), shorts or long pants. */
export function clothesFor(look: Look): { shirt: string; bottoms: string; shoes: string; shorts: boolean } {
  const c = data.clothes;
  const s = lookSeed(look);
  return {
    shirt: c.shirts[s % c.shirts.length],
    bottoms: c.bottoms[Math.floor(s / 7) % c.bottoms.length],
    shoes: c.shoes[Math.floor(s / 53) % c.shoes.length],
    shorts: (Math.floor(s / 331) % 1000) / 1000 < c.shortsShare,
  };
}

const colour = (hex: string) => new THREE.Color(hex);

// The bones, by number (0 is the hips, which nothing is fixed to directly).
const BODY = 1;
const HEAD = 2;
const EYES_BONE = 3;
const ARM_L = 4;
const ARM_R = 5;
const LEG_L = 6;
const LEG_R = 7;
const FOOT_L = 8;
const FOOT_R = 9;

/** Collects the body's pieces into one shape, each point fixed to one bone. */
class BodyBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private bone: number[] = [];

  add(piece: THREE.BufferGeometry, m: THREE.Matrix4, bone: number, paint: (p: THREE.Vector3, c: THREE.Color) => void, warp?: (p: THREE.Vector3) => void): void {
    const g = piece.index ? piece.toNonIndexed() : piece.clone();
    g.applyMatrix4(m);
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i).normalize();
      warp?.(p);
      paint(p, c);
      this.pos.push(p.x, p.y, p.z);
      this.nrm.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
      this.bone.push(bone);
    }
    g.dispose();
    piece.dispose();
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    const count = this.bone.length;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const index = new Uint16Array(count * 4);
    const weight = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      index[i * 4] = this.bone[i];
      weight[i * 4] = 1;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    geo.computeBoundingSphere();
    return geo;
  }
}

const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const ball = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const solid = (hex: THREE.Color) => (_p: THREE.Vector3, c: THREE.Color) => c.copy(hex);

/** The whole person's shape, facing +Z, standing on y = 0. */
function buildBody(look: Look, plan: BodyPlan): THREE.BufferGeometry {
  const b = new BodyBuilder();
  const skin = colour(SKINS.find((s) => s.id === look.skin)?.colour ?? SKINS[0].colour);
  const hair = colour(HAIR_COLOURS.find((c) => c.id === look.hairColour)?.colour ?? HAIR_COLOURS[0].colour);
  const iris = colour(EYES.find((e) => e.id === look.eyes)?.colour ?? '#5b3a24');
  const clothes = clothesFor(look);
  const shirt = colour(clothes.shirt);
  const bottoms = colour(clothes.bottoms);
  const shoes = colour(clothes.shoes);
  const female = look.sex === 'female';
  const { body, head, arm, leg } = plan;

  // The body: a soft bean, a little wider low down, the shirt over the top and shorts or pants below,
  // made as two halves so the edge between them is crisp.
  const mid = (body.bottom + body.top) / 2;
  const half = (body.top - body.bottom) / 2;
  const bean = (p: THREE.Vector3) => {
    const t = (p.y - body.bottom) / (body.top - body.bottom);
    let k = 1 + 0.1 * (1 - t);
    if (female) k *= 1 - 0.05 * Math.exp(-((t - 0.56) ** 2) / 0.02);
    p.x *= k;
    p.z *= k;
  };
  const cut = Math.acos(Math.min(1, Math.max(-1, (plan.waist - mid) / half)));
  const shape = at(0, mid, 0, 0, 0, 0, body.rx, half, body.rz);
  b.add(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, cut), shape, BODY, solid(shirt), bean);
  b.add(new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, cut, Math.PI - cut), shape, BODY, solid(bottoms), bean);

  // Arms: short and round, hanging a little out from the body, with short sleeves and round hands.
  for (const [side, bone] of [[1, ARM_L], [-1, ARM_R]] as const) {
    const reach = arm.length - arm.r * 2.2;
    const out = side * 0.13;
    const placed = at(side * arm.x, plan.shoulder, 0, 0, 0, out);
    const limb = new THREE.CapsuleGeometry(arm.r, reach, 6, 12);
    // Capsules stand centred on y: move it to hang down from the shoulder.
    limb.translate(0, -reach / 2, 0);
    b.add(limb, placed, bone, solid(skin));
    const sleeveLength = arm.length * 0.3;
    const sleeve = new THREE.CapsuleGeometry(arm.r * 1.16, sleeveLength, 6, 12);
    sleeve.translate(0, -sleeveLength / 2 + arm.r * 0.3, 0);
    b.add(sleeve, placed, bone, solid(shirt));
    const hand = ball(arm.r * 1.32, 12, 10);
    hand.translate(0, -reach - arm.r * 0.55, 0);
    b.add(hand, placed, bone, solid(skin));
  }

  // Legs: short and sturdy, with shorts or long pants and rounded shoes.
  const shoeH = plan.height * 0.05;
  for (const [side, bone, foot] of [[1, LEG_L, FOOT_L], [-1, LEG_R, FOOT_R]] as const) {
    const length = plan.hip - shoeH * 0.6;
    const limb = new THREE.CapsuleGeometry(leg.r, length - leg.r, 6, 12);
    limb.translate(0, -(length - leg.r) / 2, 0);
    const hip = at(side * leg.x, plan.hip, 0);
    b.add(limb, hip, bone, solid(clothes.shorts ? skin : bottoms));
    if (clothes.shorts) {
      const legOfShorts = length * 0.42;
      const shorts = new THREE.CapsuleGeometry(leg.r * 1.14, legOfShorts, 6, 12);
      shorts.translate(0, -legOfShorts / 2 + leg.r * 0.4, 0);
      b.add(shorts, hip, bone, solid(bottoms));
    }
    // Shoes have their own bones, so they stay flat on the ground as the legs swing.
    const shoe = ball(1, 14, 10);
    b.add(shoe, at(side * leg.x, shoeH * 0.55, leg.r * 0.55, 0, 0, 0, leg.r * 1.2, shoeH * 0.62, leg.r * 1.9), foot, (p, c) => {
      // A paler sole.
      c.copy(p.y < shoeH * 0.25 ? colour('#e8e4da') : shoes);
    });
  }

  // The head: big and round, with ears.
  b.add(ball(1, 32, 22), at(0, head.y, 0, 0, 0, 0, head.r * 1.02, head.r * 0.97, head.r), HEAD, solid(skin));
  const earY = plan.eye - head.r * 0.12;
  for (const side of [1, -1]) {
    b.add(ball(1, 10, 8), at(side * head.r * 0.97, earY, -head.r * 0.05, 0, 0, 0, head.r * 0.13, head.r * 0.2, head.r * 0.15), HEAD, (_p, c) => c.copy(skin).multiplyScalar(0.92));
  }

  // The face, on the front of the head: eyes, eyebrows, a nose and a small smile.
  const onFace = (x: number, y: number) => {
    const dy = y - head.y;
    return Math.sqrt(Math.max(0, head.r * head.r - x * x - dy * dy)) * 0.97;
  };
  const eyeX = head.r * 0.36;
  for (const side of [1, -1]) {
    const x = side * eyeX;
    const z = onFace(x, plan.eye);
    const white = ball(1, 14, 10);
    b.add(white, at(x, plan.eye, z, 0, 0, 0, head.r * 0.15, head.r * 0.19, head.r * 0.1), EYES_BONE, solid(colour('#fbfbf7')));
    b.add(ball(1, 12, 8), at(x, plan.eye - head.r * 0.01, z + head.r * 0.06, 0, 0, 0, head.r * 0.1, head.r * 0.12, head.r * 0.06), EYES_BONE, (p, c) => {
      // The coloured iris, darker in the middle (the pupil).
      const d = Math.hypot(p.x - x, p.y - (plan.eye - head.r * 0.01)) / (head.r * 0.1);
      c.copy(d < 0.55 ? colour('#141214') : iris);
    });
    b.add(ball(1, 6, 4), at(x + head.r * 0.035, plan.eye + head.r * 0.05, z + head.r * 0.12, 0, 0, 0, head.r * 0.03), EYES_BONE, solid(colour('#ffffff')));
    // Eyebrows, in the hair's colour, a little darker.
    const browY = plan.eye + head.r * 0.27;
    b.add(new THREE.CapsuleGeometry(head.r * 0.035, head.r * 0.17, 3, 6), at(x, browY, onFace(x, browY) + head.r * 0.01, 0, 0, Math.PI / 2 + side * 0.12), HEAD, (_p, c) => c.copy(hair).multiplyScalar(0.7));
    if (female) {
      // A flick of lashes at the outer corner.
      b.add(new THREE.CapsuleGeometry(head.r * 0.018, head.r * 0.07, 2, 4), at(x + side * head.r * 0.14, plan.eye + head.r * 0.13, z - head.r * 0.02, 0, 0, side * 0.7), EYES_BONE, solid(colour('#1a1416')));
    }
  }
  const noseY = plan.eye - head.r * 0.2;
  b.add(ball(1, 10, 8), at(0, noseY, onFace(0, noseY) + head.r * 0.02, 0, 0, 0, head.r * 0.1, head.r * 0.09, head.r * 0.08), HEAD, (_p, c) => c.copy(skin).multiplyScalar(0.9).lerp(colour('#d96c5f'), 0.12));
  const mouthY = plan.eye - head.r * 0.43;
  const smile = new THREE.TorusGeometry(head.r * 0.15, head.r * 0.025, 5, 12, Math.PI * 0.62);
  smile.rotateZ(Math.PI + Math.PI * 0.19);
  b.add(smile, at(0, mouthY + head.r * 0.12, onFace(0, mouthY) + head.r * 0.01, -0.25, 0, 0), HEAD, solid(colour('#5a2a2a')));

  addHair(b, look.hair, plan, hair);
  return b.build();
}

/** Hair styles (content/people.json, hair): short, long and ponytail, in the chosen colour. */
function addHair(b: BodyBuilder, style: string, plan: BodyPlan, hair: THREE.Color): void {
  const { head } = plan;
  const shade = (p: THREE.Vector3, c: THREE.Color) => {
    // A soft sheen on top, darker underneath.
    c.copy(hair).multiplyScalar(0.82 + 0.3 * Math.max(0, Math.min(1, (p.y - head.y) / head.r)));
  };
  // A cap over the top and back of the head, tipped back so it clears the forehead.
  const tight = style === 'ponytail' ? 1.03 : 1.045;
  const cap = new THREE.SphereGeometry(head.r * tight, 30, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
  b.add(cap, at(0, head.y + head.r * 0.02, 0, -0.42, 0, 0, 1.02, 0.98, 1), HEAD, shade);
  // Soft clumps on top for volume, so it reads as hair rather than a hat.
  const lumps = style === 'ponytail' ? 4 : 6;
  for (let k = 0; k < lumps; k++) {
    const a = (k / lumps) * Math.PI * 2 + 0.4;
    const up = 0.62 + 0.18 * ((k * 0.618) % 1);
    const d = new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up) * 0.9 - 0.15).normalize();
    const c = d.multiplyScalar(head.r * 0.93);
    b.add(ball(1, 12, 8), at(c.x, head.y + c.y, c.z, 0, a, 0, head.r * 0.34, head.r * 0.2, head.r * 0.3), HEAD, shade);
  }
  // A fringe swept to one side across the forehead.
  for (let k = -1; k <= 1; k++) {
    const x = k * head.r * 0.3;
    const y = head.y + head.r * (0.6 - 0.07 * k);
    const z = Math.sqrt(Math.max(0, head.r * head.r - x * x - (y - head.y) ** 2)) * 0.97;
    b.add(ball(1, 12, 8), at(x, y, z - head.r * 0.05, 0.35, 0, -0.35 - k * 0.1, head.r * 0.27, head.r * 0.14, head.r * 0.17), HEAD, shade);
  }
  // Sideburns in front of the ears.
  if (style !== 'long') {
    for (const side of [1, -1]) {
      b.add(ball(1, 10, 8), at(side * head.r * 0.9, head.y + head.r * 0.08, head.r * 0.18, 0, 0, 0, head.r * 0.12, head.r * 0.26, head.r * 0.16), HEAD, shade);
    }
  }
  if (style === 'long') {
    // Down the back to the shoulders, and a lock each side of the face.
    b.add(ball(1, 20, 14), at(0, head.y - head.r * 0.45, -head.r * 0.5, 0.12, 0, 0, head.r * 0.98, head.r * 1.05, head.r * 0.55), HEAD, shade);
    for (const side of [1, -1]) {
      b.add(new THREE.CapsuleGeometry(head.r * 0.2, head.r * 0.65, 4, 10), at(side * head.r * 0.86, head.y - head.r * 0.42, -head.r * 0.05, 0.08, 0, side * 0.1), HEAD, shade);
    }
  } else if (style === 'ponytail') {
    // A band and a tail at the back.
    b.add(new THREE.TorusGeometry(head.r * 0.12, head.r * 0.045, 6, 12), at(0, head.y + head.r * 0.32, -head.r * 0.98, 0.5, 0, 0), HEAD, (_p, c) => c.copy(hair).multiplyScalar(0.55));
    b.add(ball(1, 14, 12), at(0, head.y - head.r * 0.12, -head.r * 1.2, 0.35, 0, 0, head.r * 0.22, head.r * 0.62, head.r * 0.22), HEAD, shade);
  } else {
    // Short: a little extra at the back.
    b.add(ball(1, 16, 12), at(0, head.y + head.r * 0.05, -head.r * 0.28, 0, 0, 0, head.r * 0.95, head.r * 0.8, head.r * 0.8), HEAD, shade);
  }
}

let shared: THREE.MeshStandardNodeMaterial | null = null;
/** One material for everyone: the colours are in each person's shape. */
function personMaterial(): THREE.MeshStandardNodeMaterial {
  return (shared ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }));
}

const WALK_STEPS = 2.4;
const STEPS_PER_MS = 0.55;

export class Person {
  /** Placed in the world. rotation.y is which way they face: 0 is north (-Z). */
  readonly root = new THREE.Group();
  /** The model faces +Z, so it's turned round inside the root. */
  private model = new THREE.Group();
  private mesh: THREE.SkinnedMesh | null = null;
  private bones: THREE.Bone[] = [];
  private plan!: BodyPlan;
  look!: Look;
  /** Body height and eye height, metres. */
  height = 1.7;
  eyeHeight = 1.5;
  private time = Math.random() * 100;
  private phase = 0;
  private walking = 0;
  private blinkAt = 2 + Math.random() * 3;

  private constructor(private opts: PersonOptions) {
    this.root.name = 'person';
    this.model.rotation.y = Math.PI;
    this.root.add(this.model);
  }

  static async create(look: Look, opts: PersonOptions, years = look.age): Promise<Person> {
    const p = new Person(opts);
    await p.setLook(look, years);
    return p;
  }

  /** Changes how they look (the creation screen does this as you choose). */
  async setLook(look: Look, years = look.age): Promise<void> {
    this.look = look;
    this.plan = bodyPlan(look, years);
    this.height = this.plan.height;
    this.eyeHeight = this.plan.eye;
    const old = this.mesh;
    this.build();
    if (old) {
      this.model.remove(old);
      old.geometry.dispose();
      old.skeleton.dispose();
    }
  }

  private build(): void {
    const plan = this.plan;
    const bone = (x: number, y: number, z: number, parent?: THREE.Bone) => {
      const b = new THREE.Bone();
      b.position.set(x, y, z);
      parent?.add(b);
      return b;
    };
    // Bind pose, in the model's own space: each bone where its joint is.
    const hips = bone(0, plan.hip, 0);
    const body = bone(0, 0, 0, hips);
    const head = bone(0, plan.neck - plan.hip, 0, body);
    const eyes = bone(0, plan.eye - plan.neck, plan.head.r * 0.85, head);
    const armL = bone(plan.arm.x, plan.shoulder - plan.hip, 0, body);
    const armR = bone(-plan.arm.x, plan.shoulder - plan.hip, 0, body);
    const legL = bone(plan.leg.x, 0, 0, hips);
    const legR = bone(-plan.leg.x, 0, 0, hips);
    const ankle = plan.height * 0.05 * 0.55 - plan.hip;
    const footL = bone(0, ankle, 0, legL);
    const footR = bone(0, ankle, 0, legR);
    this.bones = [hips, body, head, eyes, armL, armR, legL, legR, footL, footR];
    const mesh = new THREE.SkinnedMesh(buildBody(this.look, plan), personMaterial());
    mesh.add(hips);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));
    mesh.castShadow = this.opts.shadows;
    mesh.receiveShadow = true;
    // The body moves within its bones; keep it drawn even when its first shape would be off screen.
    mesh.frustumCulled = false;
    this.mesh = mesh;
    this.model.add(mesh);
    this.pose(0);
  }

  /**
   * Moves them on: speed in metres a second. (ground is taken for the same call as before; the
   * short legs don't need each foot set on slopes.)
   */
  update(dt: number, speed: number, _ground?: (x: number, z: number) => number): void {
    this.pose(dt, speed);
  }

  private pose(dt: number, speed = 0): void {
    const [hips, body, head, eyes, armL, armR, legL, legR, footL, footR] = this.bones;
    const plan = this.plan;
    this.time += dt;
    // Ease in and out of walking.
    const target = Math.min(1, speed / 0.35);
    this.walking += (target - this.walking) * Math.min(1, dt * 6);
    const w = this.walking;
    // Short legs take quick steps: a stride to suit the speed.
    const steps = WALK_STEPS + STEPS_PER_MS * Math.min(speed, 2.5);
    this.phase += Math.PI * steps * dt;
    const stride = speed / Math.max(0.1, steps);
    const legLength = plan.hip;
    const swing = Math.asin(Math.min(0.75, stride / 2 / legLength)) * w + 0.0001;
    const s = Math.sin(this.phase);
    legL.rotation.x = swing * s;
    legR.rotation.x = -swing * s;
    // Shoes stay level, and the foot that's swinging through lifts a little, toe up.
    const c = Math.cos(this.phase);
    const lift = plan.height * 0.03 * w;
    const ankle = plan.height * 0.05 * 0.55 - plan.hip;
    footL.rotation.x = -legL.rotation.x - Math.max(0, -c) * 0.25 * w;
    footR.rotation.x = -legR.rotation.x - Math.max(0, c) * 0.25 * w;
    footL.position.y = ankle + Math.max(0, -c) * lift;
    footR.position.y = ankle + Math.max(0, c) * lift;
    armL.rotation.x = -swing * 0.9 * s;
    armR.rotation.x = swing * 0.9 * s;
    // Arms rest a little out, swaying gently when standing.
    const idle = 1 - w;
    armL.rotation.z = 0.03 + 0.02 * Math.sin(this.time * 1.3) * idle;
    armR.rotation.z = -0.03 - 0.02 * Math.sin(this.time * 1.3 + 0.6) * idle;
    // The hips drop as the legs spread, so a foot stays on the ground: a bouncy waddle.
    hips.position.y = plan.hip - legLength * (1 - Math.cos(swing * s));
    body.rotation.z = 0.05 * s * w;
    body.rotation.y = 0.07 * s * w;
    body.rotation.x = plan.stoop + 0.04 * w;
    // Breathing.
    const breath = Math.sin(this.time * 1.7);
    body.scale.set(1 + breath * 0.006, 1 + breath * 0.01, 1 + breath * 0.006);
    // Looking about now and then while standing; facing ahead when walking.
    head.rotation.y = (0.22 * Math.sin(this.time * 0.31) * Math.sin(this.time * 0.13)) * idle - 0.05 * s * w;
    head.rotation.x = 0.04 * Math.sin(this.time * 0.23) * idle - plan.stoop * 0.6;
    // Blinking every few seconds.
    let open = 1;
    const since = this.time - this.blinkAt;
    if (since > 0) {
      open = since < 0.14 ? Math.abs(since - 0.07) / 0.07 : 1;
      if (since >= 0.14) this.blinkAt = this.time + 2.2 + ((this.time * 7.31) % 3.5);
    }
    eyes.scale.y = Math.max(0.08, open);
  }

  /** Far away people are cheap enough to draw in full. */
  setFar(_far: boolean): void {}

  dispose(): void {
    if (!this.mesh) return;
    this.model.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.mesh = null;
  }
}

