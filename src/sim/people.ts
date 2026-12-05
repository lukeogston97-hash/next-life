// What a person looks like, and the rules for a new one (content/people.json, docs/design/people.md).
// Plain TypeScript: the creation screen uses it to offer choices, the server to check them.
import data from '../../content/people.json';

export type Sex = 'male' | 'female';

/** A person's look, chosen when they're made. Age is their age when made: they age in real time from then. */
export interface Look {
  sex: Sex;
  age: number;
  /** Centimetres. */
  height: number;
  /** Kilograms. */
  weight: number;
  hair: string;
  hairColour: string;
  skin: string;
  eyes: string;
}

export const PEOPLE = data;
export const NAME = data.name;
export const SEXES = data.sexes as Sex[];
export const AGE = data.age;
export const HAIR = data.hair;
export const HAIR_COLOURS = data.hairColours;
export const SKINS = data.skins;
export const EYES = data.eyes;

const YEAR_MS = 365.25 * 24 * 3600 * 1000;

/** The heights allowed for a sex and age, in whole centimetres. */
export function heightRange(sex: Sex, age: number): [number, number] {
  const h = data.height[sex];
  const t = Math.min(1, Math.max(0, (age - 13) / 5));
  return [
    Math.round(h.teen13[0] + (h.adult[0] - h.teen13[0]) * t),
    Math.round(h.teen13[1] + (h.adult[1] - h.teen13[1]) * t),
  ];
}

/** The weights allowed for a height, in whole kilograms. */
export function weightRange(heightCm: number): [number, number] {
  const m = heightCm / 100;
  return [Math.ceil(data.bmi.min * m * m), Math.floor(data.bmi.max * m * m)];
}

export function bmiOf(look: Pick<Look, 'height' | 'weight'>): number {
  const m = look.height / 100;
  return look.weight / (m * m);
}

const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

/** A sensible starting look for a sex. */
export function defaultLook(sex: Sex): Look {
  const d = data.defaults[sex];
  const age = AGE.default;
  const height = clamp(data.height[sex].default, heightRange(sex, age));
  const weight = clamp(Math.round(data.bmi.default * (height / 100) ** 2), weightRange(height));
  return { sex, age, height, weight, hair: d.hair, hairColour: d.hairColour, skin: d.skin, eyes: EYES[0].id };
}

/** Keeps a look inside the rules after one choice changes (a shorter age range, say). */
export function settleLook(look: Look): Look {
  const age = Math.round(clamp(look.age, [AGE.min, AGE.max]));
  const height = Math.round(clamp(look.height, heightRange(look.sex, age)));
  const weight = Math.round(clamp(look.weight, weightRange(height)));
  return { ...look, age, height, weight };
}

/** Eye colours are picked for people at random, in the shares in content/people.json. */
export function randomEyes(rand: () => number): string {
  const total = EYES.reduce((s, e) => s + e.share, 0);
  let r = rand() * total;
  for (const e of EYES) {
    r -= e.share;
    if (r < 0) return e.id;
  }
  return EYES[0].id;
}

/** Checks a look sent to the server. Returns the look, or what's wrong with it. */
export function checkLook(input: unknown): Look | string {
  if (!input || typeof input !== 'object') return 'look missing';
  const v = input as Record<string, unknown>;
  const sex = v.sex;
  if (sex !== 'male' && sex !== 'female') return 'sex';
  const num = (k: string) => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? Math.round(v[k] as number) : NaN);
  const age = num('age');
  if (!(age >= AGE.min && age <= AGE.max)) return 'age';
  const height = num('height');
  const [hMin, hMax] = heightRange(sex, age);
  if (!(height >= hMin && height <= hMax)) return 'height';
  const weight = num('weight');
  const [wMin, wMax] = weightRange(height);
  if (!(weight >= wMin && weight <= wMax)) return 'weight';
  const pick = <T extends { id: string }>(k: string, list: T[]) => (list.some((e) => e.id === v[k]) ? (v[k] as string) : null);
  const hair = pick('hair', HAIR);
  if (!hair) return 'hair';
  const hairColour = pick('hairColour', HAIR_COLOURS);
  if (!hairColour) return 'hairColour';
  const skin = pick('skin', SKINS);
  if (!skin) return 'skin';
  const eyes = pick('eyes', EYES);
  if (!eyes) return 'eyes';
  return { sex, age, height, weight, hair, hairColour, skin, eyes };
}

/**
 * Tidies a name as it's typed: letters from any language, spaces, hyphens and apostrophes only, no
 * doubled or leading spaces, and no longer than the most allowed (content/people.json, name).
 */
export function tidyName(input: string): string {
  const kept = input
    .normalize('NFC')
    .replace(/[^\p{L}\p{M} '’-]/gu, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^ /, '');
  return [...kept].slice(0, NAME.max).join('');
}

/** Checks a name sent to the server. Returns the name, tidied, or null if it isn't one. */
export function checkName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = tidyName(input).trim();
  return /\p{L}/u.test(name) ? name : null;
}

/** Age now, in years with a fraction: people age in real time from the moment they're made. */
export function ageNow(look: Look, born: number, now: number): number {
  return look.age + Math.max(0, now - born) / YEAR_MS;
}
