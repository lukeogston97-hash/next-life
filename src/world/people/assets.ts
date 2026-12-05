// The people data (public/assets/people, made by tools/people/build.py from CC0 MakeHuman data): one
// file with the body, its shapes, skeleton and the parts that sit on it, plus textures loaded as needed.
import * as THREE from 'three/webgpu';

export const PEOPLE_ASSETS = `${import.meta.env.BASE_URL}assets/people/`;

type Arr = Float32Array | Uint16Array | Int16Array | Uint8Array | Uint32Array;
const TYPES = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array } as const;

export interface BoneDef {
  name: string;
  parent: number;
  /** The body points whose middle is the bone's head, and its tail. */
  head: number[];
  tail: number[];
}

export interface PartDef {
  material: 'hair' | 'brows' | 'lashes' | 'eyes' | 'hide' | 'skin';
  /** Per axis: two body points and the distance between them the part was made for (or none). */
  scale: [number, number, number][] | null;
  count: number;
  hem: 'skirt' | 'band' | null;
}

export interface PeopleData {
  points: number;
  base: Float32Array;
  targets: Map<string, { data: Int16Array; scale: number }>;
  bones: BoneDef[];
  body: { count: number; base: Uint16Array; uv: Float32Array; index: Uint16Array; skinIndex: Uint8Array; skinWeight: Uint8Array };
  parts: Map<string, PartDef & { refs: Uint16Array; weights: Float32Array; offsets: Float32Array; uv: Float32Array; index: Uint16Array; skinIndex: Uint8Array; skinWeight: Uint8Array }>;
  /** Each skin texture's typical colour (sRGB, 0 to 1), to tint it to a chosen tone. */
  skinTones: Record<string, [number, number, number]>;
}

let loading: Promise<PeopleData> | null = null;

/** Loads the people data once, however many people are made. */
export function loadPeople(): Promise<PeopleData> {
  return (loading ??= (async () => {
    const [bin, tex] = await Promise.all([
      fetch(PEOPLE_ASSETS + 'people.nlp').then(async (r) => {
        if (!r.ok) throw new Error(`people data: ${r.status}`);
        const raw = await r.arrayBuffer();
        // Stored gzipped; some servers unzip it on the way, some don't.
        const head = new Uint8Array(raw, 0, 2);
        if (head[0] !== 0x1f || head[1] !== 0x8b) return raw;
        if (typeof DecompressionStream === 'undefined') {
          // Older phones (iOS before 16.4) can't unzip by themselves: a small unzipper, loaded only for them.
          const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
          return gunzipSync(new Uint8Array(raw)).slice().buffer;
        }
        return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }),
      fetch(PEOPLE_ASSETS + 'textures.json').then((r) => r.json() as Promise<{ skinTones: Record<string, [number, number, number]> }>),
    ]);
    return parsePeople(bin, tex.skinTones);
  })());
}

/** Reads the people data file (unzipped). Exported for the checks in tests/. */
export function parsePeople(buf: ArrayBuffer, skinTones: PeopleData['skinTones']): PeopleData {
  const view = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  if (magic !== 'NLP1') throw new Error('people data: not a people file');
  const headLength = view.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, headLength))) as {
    meta: { points: number; targets: { name: string; scale: number }[]; bones: BoneDef[]; body: { count: number }; parts: Record<string, PartDef> };
    arrays: { name: string; type: keyof typeof TYPES; offset: number; length: number }[];
  };
  const start = 8 + headLength;
  const arrays = new Map<string, Arr>();
  for (const a of head.arrays) arrays.set(a.name, new TYPES[a.type](buf, start + a.offset, a.length));
  const get = <T extends Arr>(name: string) => {
    const a = arrays.get(name);
    if (!a) throw new Error(`people data: missing ${name}`);
    return a as T;
  };
  const { meta } = head;
  const targets = new Map(meta.targets.map((t) => [t.name, { data: get<Int16Array>(`t:${t.name}`), scale: t.scale }]));
  const parts = new Map(
    Object.entries(meta.parts).map(([key, def]) => [
      key,
      {
        ...def,
        refs: get<Uint16Array>(`${key}:refs`),
        weights: get<Float32Array>(`${key}:weights`),
        offsets: get<Float32Array>(`${key}:offsets`),
        uv: get<Float32Array>(`${key}:uv`),
        index: get<Uint16Array>(`${key}:index`),
        skinIndex: get<Uint8Array>(`${key}:skinIndex`),
        skinWeight: get<Uint8Array>(`${key}:skinWeight`),
      },
    ]),
  );
  return {
    points: meta.points,
    base: get<Float32Array>('base'),
    targets,
    bones: meta.bones,
    body: {
      count: meta.body.count,
      base: get<Uint16Array>('body:base'),
      uv: get<Float32Array>('body:uv'),
      index: get<Uint16Array>('body:index'),
      skinIndex: get<Uint8Array>('body:skinIndex'),
      skinWeight: get<Uint8Array>('body:skinWeight'),
    },
    parts,
    skinTones,
  };
}

const textures = new Map<string, Promise<THREE.Texture>>();
const loader = new THREE.TextureLoader();

/** A people texture, loaded once and shared. */
export function peopleTexture(file: string, colour: boolean, repeat = false): Promise<THREE.Texture> {
  const key = `${file}|${colour}|${repeat}`;
  let t = textures.get(key);
  if (!t) {
    t = loader.loadAsync(PEOPLE_ASSETS + file).then((tex) => {
      if (colour) tex.colorSpace = THREE.SRGBColorSpace;
      if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      return tex;
    });
    textures.set(key, t);
  }
  return t;
}
