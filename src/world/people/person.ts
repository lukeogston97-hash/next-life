// A person in the world: a realistic body shaped from their look, with hair, eyes, eyebrows, lashes and
// hide coverings fitted to it, on a skeleton that walks and runs (docs/design/people.md).
// Everything is fitted on this computer from the shared people data, so a look is all that travels.
import * as THREE from 'three/webgpu';
import { HAIR, HAIR_COLOURS, SKINS, type Look } from '../../sim/people';
import { T } from '../tsl';
import { loadPeople, peopleTexture, type PeopleData } from './assets';
import { Motion, type MotionRig } from './motion';
import { fitBones, makeBones } from './rig';
import { shapeFor, type Shape } from './shape';

const { bool, float, mx_noise_float, positionWorld, step, uniform, uv } = T;

type PartKey = string;

/** The parts a look wears, in drawing order. */
function partsFor(look: Look): PartKey[] {
  const hair = HAIR.find((h) => h.id === look.hair)?.model ?? HAIR[0].model;
  const parts = ['eyes', `brows-${look.sex}`, `lashes-${look.sex}`, `hair-${hair}`, 'hide-skirt', `body-low-${look.sex}`];
  if (look.sex === 'female') parts.push('hide-chest');
  return parts;
}

/** Parts only drawn close up; the simpler body only far away. */
const CLOSE_ONLY = new Set(['eyes', 'brows', 'lashes']);

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexToLinear(hex: string): THREE.Color {
  return new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);
}

/** Which skin texture suits a look: by the tone's family, age and sex. */
function skinFile(look: Look, years: number): string {
  const family = SKINS.find((s) => s.id === look.skin)?.base ?? 'light';
  const band = years < 33 ? 'young' : years < 58 ? 'middleage' : 'old';
  return `skin-${family}-${band}-${look.sex}.jpg`;
}

export interface PersonOptions {
  /** Shadows cost a little: off for people far away (later) or on slow settings. */
  shadows: boolean;
}


/** In first person, your own head isn't drawn: what's above the chin (HEAD_DROP under the eyes) and
 *  within HEAD_CLEAR across of the middle of the head. */
const HEAD_CLEAR = 0.25;
const HEAD_DROP = 0.13;
const WORLD_AT = new THREE.Vector3();
const WORLD_TURN = new THREE.Quaternion();
export class Person {
  /** Placed in the world. rotation.y is which way they face: 0 is north (-Z). */
  readonly root = new THREE.Group();
  /** The model faces +Z, so it's turned round inside the root. */
  private model = new THREE.Group();
  private skeleton!: THREE.Skeleton;
  private bones = new Map<string, THREE.Bone>();
  private boneList: THREE.Bone[] = [];
  private body!: THREE.SkinnedMesh;
  private parts = new Map<PartKey, THREE.SkinnedMesh>();
  private motion!: Motion;
  private rig!: MotionRig;
  private shape!: Shape;
  look!: Look;
  /** Body height and eye height, metres. */
  height = 1.7;
  eyeHeight = 1.6;
  /** In first person, how far round the head (where the eyes are, in the world) it isn't drawn; 0 otherwise. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly hideNear: any = uniform(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly headAt: any = uniform(new THREE.Vector3());
  private years = 0;
  private far = false;

  private constructor(
    private data: PeopleData,
    private opts: PersonOptions,
  ) {
    this.root.name = 'person';
    this.model.rotation.y = Math.PI;
    this.root.add(this.model);
  }

  static async create(look: Look, opts: PersonOptions, years = look.age): Promise<Person> {
    const data = await loadPeople();
    const p = new Person(data, opts);
    p.buildSkeleton();
    await p.setLook(look, years);
    return p;
  }

  /** Changes how they look (the creation screen does this as you choose). */
  async setLook(look: Look, years = look.age): Promise<void> {
    const old = this.look;
    this.look = look;
    this.years = years;
    this.shape = shapeFor(this.data, look, years);
    this.height = this.shape.height;
    this.fitSkeleton();
    this.fitBody();
    const wanted = new Set(partsFor(look));
    for (const [key, mesh] of this.parts) {
      if (!wanted.has(key)) {
        this.model.remove(mesh);
        mesh.geometry.dispose();
        this.parts.delete(key);
      }
    }
    for (const key of wanted) this.fitPart(key);
    this.eyeHeight = this.measureEyes();
    this.showDetail();
    await this.dress(look, old);
  }

  /**
   * Moves them on: speed in metres a second. ground, if given, is the height of the ground at a point in
   * the world, so each foot sits on it (on a slope one foot is higher than the other).
   */
  update(dt: number, speed: number, ground?: (x: number, z: number) => number): void {
    if (!ground) return this.motion.update(dt, speed);
    // Where the root is in the world, and which way it faces: it may be inside something else that's
    // moved and turned (your own person is inside the player).
    const at = this.root.getWorldPosition(WORLD_AT);
    this.headAt.value.set(at.x, at.y + this.eyeHeight, at.z);
    const turn = this.root.getWorldQuaternion(WORLD_TURN);
    // The model is turned round inside the root.
    const yaw = 2 * Math.atan2(turn.y, turn.w) + Math.PI;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    this.motion.update(dt, speed, (x, z) => ground(at.x + c * x + s * z, at.z - s * x + c * z) - at.y);
  }

  /** Seen from inside its own head (first person): leaves out what's within reach of the camera. */
  setSeenFromInside(inside: boolean): void {
    this.hideNear.value = inside ? HEAD_CLEAR : 0;
  }

  /** Far away: a simpler body, without eyes, brows and lashes (about a tenth of the drawing). */
  setFar(far: boolean): void {
    if (far === this.far) return;
    this.far = far;
    this.showDetail();
  }

  private showDetail(): void {
    this.body.visible = !this.far;
    for (const [key, mesh] of this.parts) {
      const kind = this.data.parts.get(key)?.material;
      if (kind === 'skin') mesh.visible = this.far;
      else if (kind && CLOSE_ONLY.has(kind)) mesh.visible = !this.far;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.body.geometry.dispose();
    for (const m of this.parts.values()) m.geometry.dispose();
    this.skeleton.dispose();
  }

  // ---------- Building ----------

  private buildSkeleton(): void {
    const bones = makeBones(this.data);
    this.boneList = bones.list;
    this.bones = bones.byName;
    for (const root of bones.roots) this.model.add(root);
    this.skeleton = new THREE.Skeleton(this.boneList);
  }

  /** Places every bone at its joint for this body, standing straight (all turns undone). */
  private fitSkeleton(): void {
    const { heads, rig } = fitBones(this.data, this.shape, this.look, { list: this.boneList, byName: this.bones, roots: [] });
    this.rig = rig;
    this.motion = new Motion(this.rig);
    // Bind in the model's own space: every bone starts unturned at its joint.
    heads.forEach((h, i) => this.skeleton.boneInverses[i].makeTranslation(-h.x, -h.y, -h.z));
  }

  private fitBody(): void {
    const d = this.data.body;
    const p = this.shape.points;
    const n = d.count;
    let mesh = this.body;
    if (!mesh) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(d.skinIndex), 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from(d.skinWeight, (w) => w / 255), 4));
      geo.setIndex(new THREE.BufferAttribute(d.index, 1));
      mesh = this.body = this.skinned(geo, new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 }));
      mesh.name = 'body';
    }
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const k = d.base[i] * 3;
      pos.setXYZ(i, p[k], p[k + 1], p[k + 2]);
    }
    pos.needsUpdate = true;
    // Normals over the welded body, so texture seams don't show as creases.
    const acc = new Float32Array(this.data.points * 3);
    const idx = d.index;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      const i0 = d.base[idx[t]] * 3;
      const i1 = d.base[idx[t + 1]] * 3;
      const i2 = d.base[idx[t + 2]] * 3;
      a.set(p[i1] - p[i0], p[i1 + 1] - p[i0 + 1], p[i1 + 2] - p[i0 + 2]);
      b.set(p[i2] - p[i0], p[i2 + 1] - p[i0 + 1], p[i2 + 2] - p[i0 + 2]);
      c.crossVectors(a, b);
      for (const i of [i0, i1, i2]) {
        acc[i] += c.x;
        acc[i + 1] += c.y;
        acc[i + 2] += c.z;
      }
    }
    const nrm = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const k = d.base[i] * 3;
      a.set(acc[k], acc[k + 1], acc[k + 2]).normalize();
      nrm.setXYZ(i, a.x, a.y, a.z);
    }
    nrm.needsUpdate = true;
    this.bound(mesh);
  }

  /** Fits a part to the body: each point hangs off up to three body points, plus an offset sized to the body. */
  private fitPart(key: PartKey): void {
    const def = this.data.parts.get(key);
    if (!def) return;
    const p = this.shape.points;
    const n = def.count;
    let mesh = this.parts.get(key);
    if (!mesh) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(def.uv, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(def.skinIndex), 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from(def.skinWeight, (w) => w / 255), 4));
      geo.setIndex(new THREE.BufferAttribute(def.index, 1));
      mesh = this.skinned(geo, new THREE.MeshStandardNodeMaterial());
      mesh.name = key;
      mesh.castShadow = this.opts.shadows && (def.material === 'hair' || def.material === 'hide' || def.material === 'skin');
      // The simpler body shares the body's skin.
      if (def.material === 'skin') mesh.material = this.body.material;
      this.parts.set(key, mesh);
    }
    const sx = def.scale ? scaleOn(p, def.scale[0], 0) : 1;
    const sy = def.scale ? scaleOn(p, def.scale[1], 1) : 1;
    const sz = def.scale ? scaleOn(p, def.scale[2], 2) : 1;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const { refs, weights, offsets } = def;
    for (let i = 0; i < n; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      for (let j = 0; j < 3; j++) {
        const w = weights[i * 3 + j];
        if (w === 0) continue;
        const k = refs[i * 3 + j] * 3;
        x += w * p[k];
        y += w * p[k + 1];
        z += w * p[k + 2];
      }
      pos.setXYZ(i, x + offsets[i * 3] * sx, y + offsets[i * 3 + 1] * sy, z + offsets[i * 3 + 2] * sz);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    this.bound(mesh);
  }

  private skinned(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.SkinnedMesh {
    // In first person the camera is inside your own head: the head (everything just under the camera's
    // height and above, close round it) isn't drawn, though it still casts its shadow. Below the chin
    // it's all there: shoulders, chest, arms, legs and feet.
    const node = mat as THREE.MeshStandardNodeMaterial;
    const head = positionWorld.y.greaterThan(this.headAt.y.sub(HEAD_DROP)).and(positionWorld.xz.distance(this.headAt.xz).lessThan(this.hideNear));
    node.maskNode = head.not();
    node.maskShadowNode = bool(true);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.castShadow = this.opts.shadows;
    mesh.receiveShadow = true;
    this.model.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    return mesh;
  }

  /** A sphere round the whole person in any pose, for deciding whether they're on screen. */
  private bound(mesh: THREE.SkinnedMesh): void {
    mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.height * 0.5, 0), this.height * 0.75);
    mesh.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1).multiplyScalar(this.height * 0.6), new THREE.Vector3(1, 1.7, 1).multiplyScalar(this.height * 0.6));
  }

  private measureEyes(): number {
    const eyes = this.parts.get('eyes');
    if (!eyes) return this.height * 0.93;
    eyes.geometry.computeBoundingBox();
    const box = eyes.geometry.boundingBox!;
    const y = (box.min.y + box.max.y) / 2;
    this.bound(eyes);
    return y;
  }

  // ---------- Materials ----------

  private async dress(look: Look, old: Look | undefined): Promise<void> {
    const years = this.years;
    const skinColour = hexToLinear(SKINS.find((s) => s.id === look.skin)?.colour ?? SKINS[0].colour);
    const hairColour = hexToLinear(HAIR_COLOURS.find((c) => c.id === look.hairColour)?.colour ?? HAIR_COLOURS[0].colour);
    const skin = skinFile(look, years);
    const hairModel = HAIR.find((h) => h.id === look.hair)?.model ?? HAIR[0].model;
    const [skinTex, hairTex, eyesTex, browsTex, lashesTex, hideTex, hideNormal] = await Promise.all([
      peopleTexture(skin, true),
      // Hair, brows and lashes are grey: kept as plain numbers (not sRGB) so the colour maths is simple.
      peopleTexture(`hair-${hairModel}.png`, false),
      peopleTexture(`eyes-${look.eyes}.png`, true),
      peopleTexture(`brows-${look.sex}.png`, false),
      peopleTexture(`lashes-${look.sex}.png`, false),
      peopleTexture('hide.jpg', true, true),
      peopleTexture('hide-normal.jpg', false, true),
    ]);
    if (this.look !== look) return; // changed again while loading
    void old;

    // Skin: the texture tinted from its own typical colour to the chosen tone.
    const avg = this.data.skinTones[skin] ?? [0.8, 0.6, 0.5];
    const tint = new THREE.Color(
      skinColour.r / srgbToLinear(avg[0]),
      skinColour.g / srgbToLinear(avg[1]),
      skinColour.b / srgbToLinear(avg[2]),
    );
    const bodyMat = this.body.material as THREE.MeshStandardNodeMaterial;
    bodyMat.map = skinTex;
    bodyMat.color.copy(tint);
    bodyMat.roughness = 0.58;
    bodyMat.needsUpdate = true;

    for (const [key, mesh] of this.parts) {
      const def = this.data.parts.get(key)!;
      const mat = mesh.material as THREE.MeshStandardNodeMaterial;
      switch (def.material) {
        case 'skin':
          break;
        case 'hair':
          mat.map = hairTex;
          // The hair texture's strands average 0.5 grey, so twice the colour gives the colour.
          mat.color.copy(hairColour).multiplyScalar(2);
          mat.alphaTest = 0.4;
          // Softer strand edges where the screen is multisampled (ignored where it isn't).
          mat.alphaToCoverage = true;
          mat.side = THREE.DoubleSide;
          mat.roughness = 0.62;
          break;
        case 'brows':
          mat.map = browsTex;
          mat.color.copy(hairColour).lerp(new THREE.Color(0.02, 0.016, 0.012), 0.3);
          mat.alphaTest = 0.3;
          mat.roughness = 0.8;
          break;
        case 'lashes':
          mat.map = lashesTex;
          mat.color.setRGB(0.05, 0.04, 0.035);
          mat.alphaTest = 0.35;
          mat.side = THREE.DoubleSide;
          break;
        case 'eyes':
          mat.map = eyesTex;
          // The cornea is see-through in the texture: let it go, so the iris shows.
          mat.alphaTest = 0.5;
          mat.roughness = 0.12;
          break;
        case 'hide': {
          mat.map = hideTex;
          mat.normalMap = hideNormal;
          mat.roughness = 0.82;
          mat.side = THREE.DoubleSide;
          // Cut along the body: a neat top edge, and a rough, uneven lower edge.
          const u = uv().x;
          const v = uv().y;
          const jag = mx_noise_float(u.mul(7.0)).mul(0.07).add(mx_noise_float(u.mul(23.0)).mul(0.025));
          const fine = mx_noise_float(u.mul(31.0)).mul(0.012);
          mat.opacityNode =
            def.hem === 'band'
              ? step(float(0.035).add(jag), v).mul(step(v, float(0.965).sub(jag)))
              : step(fine, v).mul(step(v, float(0.94).add(jag)));
          mat.alphaTest = 0.5;
          break;
        }
      }
      mat.needsUpdate = true;
    }
  }
}

/** How much bigger a part must be along one axis to fit this body: the gap between two body points now
 *  over the gap the part was made for. */
function scaleOn(p: Float32Array, [a, b, made]: [number, number, number], axis: number): number {
  return Math.abs(p[a * 3 + axis] - p[b * 3 + axis]) / made;
}

