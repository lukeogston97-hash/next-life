// A person's body shape from their look: MakeHuman's body shapes blended by sex, age and weight, then sized
// to their exact height, standing on y = 0, facing +z (docs/design/people.md).
import { bmiOf, type Look } from '../../sim/people';
import type { PeopleData } from './assets';

/** MakeHuman's age scale: 0.1875 is 11 years, 0.5 is 25, 1 is 90. */
function ageParam(years: number): number {
  if (years <= 11) return 0.1875 * (years / 11);
  if (years <= 25) return 0.1875 + ((years - 11) / 14) * 0.3125;
  return Math.min(1, 0.5 + ((years - 25) / 65) * 0.5);
}

/** How heavy the body looks, 0 (thin) to 1 (heavy), from body mass index: 22 is average. */
export function weightParam(bmi: number): number {
  if (bmi <= 22) return Math.max(0, 0.5 - ((22 - bmi) / 6) * 0.5);
  return Math.min(1, 0.5 + ((bmi - 22) / 16) * 0.5);
}

export interface Shape {
  /** Every kept body point, x y z in metres. */
  points: Float32Array;
  /** Body height in metres (feet to the top of the head). */
  height: number;
}

/** The body's points for a look, at an age (people age in real time, so this can be later than look.age). */
export function shapeFor(data: PeopleData, look: Look, years = look.age): Shape {
  const a = ageParam(years);
  const ages: [string, number][] =
    a < 0.5 ? [['child', (0.5 - a) / 0.3125], ['young', 1 - (0.5 - a) / 0.3125]] : [['young', (1 - a) / 0.5], ['old', (a - 0.5) / 0.5]];
  const w = weightParam(bmiOf(look));
  const thin = Math.max(0, (0.5 - w) / 0.5);
  const heavy = Math.max(0, (w - 0.5) / 0.5);

  const p = new Float32Array(data.base);
  const add = (name: string, k: number) => {
    if (k <= 0) return;
    const t = data.targets.get(name);
    if (!t) throw new Error(`no body shape ${name}`);
    const s = t.scale * k;
    const d = t.data;
    for (let i = 0; i < p.length; i++) p[i] += d[i] * s;
  };
  for (const [age, k] of ages) {
    if (k <= 0) continue;
    add(`${look.sex}-${age}`, k);
    add(`${look.sex}-${age}-minweight`, k * thin);
    add(`${look.sex}-${age}-maxweight`, k * heavy);
  }

  // Stand on the ground and size to the chosen height, measured over the body itself.
  let lo = Infinity;
  let hi = -Infinity;
  const body = data.body.base;
  for (let i = 0; i < body.length; i++) {
    const y = p[body[i] * 3 + 1];
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const height = look.height / 100;
  const s = height / (hi - lo);
  for (let i = 0; i < p.length; i += 3) {
    p[i] *= s;
    p[i + 1] = (p[i + 1] - lo) * s;
    p[i + 2] *= s;
  }
  return { points: p, height };
}

/** The middle of some points. */
export function middle(points: Float32Array, ids: readonly number[], out: { x: number; y: number; z: number }) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const i of ids) {
    x += points[i * 3];
    y += points[i * 3 + 1];
    z += points[i * 3 + 2];
  }
  const n = ids.length || 1;
  out.x = x / n;
  out.y = y / n;
  out.z = z / n;
  return out;
}
