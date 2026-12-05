// Everyone else in the world: where the server says they are, moved smoothly between its updates.
// People who are away stand where they were left. Bodies are made as people come near enough to see,
// and names show over the heads of people near you.
import * as THREE from 'three/webgpu';
import { NAME, ageNow } from '../sim/people';
import type { Move, OtherPerson } from '../sim/protocol';
import { feetHeight } from '../sim/walk';
import { Person } from './people/person';

/** Draw others this far behind the newest news, so there's always a next position to move towards. */
const DELAY_MS = 220;
/** Past this distance people are drawn simpler. */
const FAR = 22;

interface Sample {
  t: number;
  x: number;
  z: number;
  yaw: number;
  g: number;
}

interface Other {
  info: OtherPerson;
  samples: Sample[];
  person: Person | null;
  making: boolean;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  /** Their name over their head, while it shows. */
  tag: HTMLElement | null;
}

export class Others {
  readonly group = new THREE.Group();
  private people = new Map<string, Other>();
  private nameLayer: HTMLElement | null = null;
  private head = new THREE.Vector3();

  constructor(
    private shadows: boolean,
    private maxBodies: number,
    private now: () => number,
    /** The height of the ground where it's drawn, for standing on. */
    private ground: (x: number, z: number) => number = feetHeight,
  ) {
    this.group.name = 'others';
  }

  /** Everyone, as the server listed them when you arrived. */
  reset(list: OtherPerson[]): void {
    for (const id of [...this.people.keys()]) this.remove(id);
    for (const p of list) this.upsert(p);
  }

  /** Someone appeared, or came or went (online or away). */
  upsert(info: OtherPerson): void {
    const known = this.people.get(info.id);
    if (known) {
      known.info = info;
      known.samples.push({ t: this.now(), x: info.x, z: info.z, yaw: info.yaw, g: info.g });
      return;
    }
    this.people.set(info.id, {
      info, samples: [{ t: this.now(), x: info.x, z: info.z, yaw: info.yaw, g: info.g }],
      person: null, making: false, x: info.x, z: info.z, yaw: info.yaw, speed: 0, tag: null,
    });
  }

  moves(list: Move[], at: number): void {
    for (const [id, x, z, yaw, g] of list) {
      const o = this.people.get(id);
      if (!o) continue;
      o.samples.push({ t: at, x, z, yaw, g });
      if (o.samples.length > 30) o.samples.splice(0, o.samples.length - 30);
    }
  }

  remove(id: string): void {
    const o = this.people.get(id);
    if (!o) return;
    o.person?.dispose();
    o.tag?.remove();
    this.people.delete(id);
  }

  /** Where names are shown: a layer over the world. */
  setNameLayer(layer: HTMLElement | null): void {
    this.nameLayer = layer;
  }

  /** Puts names over the heads of people near you (content/people.json, name). */
  placeNames(camera: THREE.Camera, width: number, height: number, viewer: { x: number; z: number }): void {
    camera.updateMatrixWorld();
    const range = NAME.showWithin;
    for (const o of this.people.values()) {
      const near = Math.hypot(o.x - viewer.x, o.z - viewer.z);
      const p = this.head;
      let shown = !!(this.nameLayer && o.person && o.info.name && near <= range);
      if (shown && o.person) {
        p.set(o.x, this.ground(o.x, o.z) + o.person.height + 0.2, o.z).applyMatrix4(camera.matrixWorldInverse);
        // Only in front of the camera, and on the screen.
        shown = p.z < -0.2 && Math.abs(p.applyMatrix4(camera.projectionMatrix).x) < 1.1 && Math.abs(p.y) < 1.1;
      }
      if (!shown) {
        if (o.tag) o.tag.style.display = 'none';
        continue;
      }
      if (!o.tag) {
        o.tag = document.createElement('div');
        o.tag.className = 'name-tag';
        this.nameLayer!.appendChild(o.tag);
      }
      // Written as text, never as page code: names come from other players.
      if (o.tag.textContent !== o.info.name) o.tag.textContent = o.info.name;
      const x = (p.x * 0.5 + 0.5) * width;
      const y = (-p.y * 0.5 + 0.5) * height;
      o.tag.style.display = '';
      o.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      // Fades out over the last 2 metres.
      o.tag.style.opacity = Math.min(1, Math.max(0, (range - near) / 2)).toFixed(2);
    }
  }

  clear(): void {
    for (const id of [...this.people.keys()]) this.remove(id);
  }

  get count(): number {
    return this.people.size;
  }

  update(dt: number, viewer: { x: number; z: number }): void {
    const t = this.now() - DELAY_MS;
    for (const o of this.people.values()) {
      const s = o.samples;
      // Between the two samples either side of t; standing at the last one once they stop coming.
      while (s.length > 2 && s[1].t <= t) s.shift();
      const a = s[0];
      const b = s[1] ?? a;
      const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
      const x = a.x + (b.x - a.x) * k;
      const z = a.z + (b.z - a.z) * k;
      const dx = x - o.x;
      const dz = z - o.z;
      const moved = Math.hypot(dx, dz);
      const speed = dt > 0 ? moved / dt : 0;
      o.speed += (Math.min(5, speed) - o.speed) * Math.min(1, dt * 6);
      o.x = x;
      o.z = z;
      // Face the way they're going, or the way they last faced when still.
      const goal = moved > 0.002 ? Math.atan2(-dx, -dz) : b.yaw;
      let d = goal - o.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      o.yaw += d * Math.min(1, dt * 8);
    }
    this.showNearest(viewer);
    for (const o of this.people.values()) {
      if (!o.person) continue;
      o.person.root.position.set(o.x, this.ground(o.x, o.z), o.z);
      o.person.setFar(Math.hypot(o.x - viewer.x, o.z - viewer.z) > FAR);
      o.person.root.rotation.y = o.yaw;
      o.person.update(dt, o.speed, this.ground);
    }
  }

  /** Makes bodies for the nearest people and lets go of the furthest, past the limit. */
  private showNearest(viewer: { x: number; z: number }): void {
    const all = [...this.people.values()].sort((p, q) => dist(p, viewer) - dist(q, viewer));
    all.forEach((o, i) => {
      const want = i < this.maxBodies;
      if (want && !o.person && !o.making) {
        o.making = true;
        Person.create(o.info.look, { shadows: this.shadows }, ageNow(o.info.look, o.info.born, this.now()))
          .then((person) => {
            o.making = false;
            if (!this.people.has(o.info.id)) return person.dispose();
            o.person = person;
            this.group.add(person.root);
          })
          .catch(() => (o.making = false));
      } else if (!want && o.person) {
        o.person.dispose();
        o.person = null;
      }
    });
  }
}

function dist(o: { x: number; z: number }, v: { x: number; z: number }): number {
  return Math.hypot(o.x - v.x, o.z - v.z);
}
