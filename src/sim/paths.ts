// Finding a way on foot: round tree trunks, rocks and logs, and not into deep water. A grid over the world
// (half-metre squares), searched with A*, then straightened so people walk in straight lines between
// corners rather than zig-zagging square to square. Plain TypeScript, so the server can use the same
// paths later (people carrying on while you're away).
import { WORLD_HALF } from './land';
import { WALK, type Barrier, type Solid } from './walk';

export interface Point {
  x: number;
  z: number;
}

/** Metres a square. */
const CELL = 0.5;

export class PathGrid {
  /** Squares along each side. */
  readonly size: number;
  private readonly half: number;
  /** 1 where a person can't stand. */
  private readonly blocked: Uint8Array;

  constructor(solids: readonly Solid[], barriers: readonly Barrier[] = []) {
    this.half = WORLD_HALF - WALK.edgeMargin;
    this.size = Math.ceil((2 * this.half) / CELL);
    const n = this.size;
    this.blocked = new Uint8Array(n * n);
    // Solid things, with room for a person's shoulders and a little to spare.
    for (const s of solids) {
      const r = s.r + WALK.radius + 0.05;
      const [i0, j0] = this.cellOf(s.x - r, s.z - r);
      const [i1, j1] = this.cellOf(s.x + r, s.z + r);
      for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) {
        for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
          const { x, z } = this.centre(i, j);
          if ((x - s.x) ** 2 + (z - s.z) ** 2 < r * r) this.blocked[j * n + i] = 1;
        }
      }
    }
    // Deep water and the like: a square is blocked if the barrier would push a person off it.
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (this.blocked[j * n + i]) continue;
        const { x, z } = this.centre(i, j);
        if (barriers.some((b) => b.push(x, z) !== null)) this.blocked[j * n + i] = 1;
      }
    }
  }

  private cellOf(x: number, z: number): [number, number] {
    return [Math.floor((x + this.half) / CELL), Math.floor((z + this.half) / CELL)];
  }

  private centre(i: number, j: number): Point {
    return { x: -this.half + (i + 0.5) * CELL, z: -this.half + (j + 0.5) * CELL };
  }

  private open(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.size && j < this.size && !this.blocked[j * this.size + i];
  }

  /** Whether a person can stand at x, z. */
  free(x: number, z: number): boolean {
    const [i, j] = this.cellOf(x, z);
    return this.open(i, j);
  }

  /** The nearest place a person can stand to x, z, within reach metres, or null. */
  nearestFree(x: number, z: number, reach = 4): Point | null {
    if (this.free(x, z)) return { x, z };
    const [ci, cj] = this.cellOf(x, z);
    const rings = Math.ceil(reach / CELL);
    let best: Point | null = null;
    let bestD = Infinity;
    for (let ring = 1; ring <= rings; ring++) {
      for (let j = cj - ring; j <= cj + ring; j++) {
        for (let i = ci - ring; i <= ci + ring; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring || !this.open(i, j)) continue;
          const c = this.centre(i, j);
          const d = (c.x - x) ** 2 + (c.z - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
      }
      // Anything found in this ring is nearer than anything in the next.
      if (best) return best;
    }
    return null;
  }

  /** Going from a towards b, the first place a person can stand (or null if there's none on the way). */
  private firstFree(a: Point, b: Point): Point | null {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(d / (CELL * 0.5));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (this.free(x, z)) {
        const [i, j] = this.cellOf(x, z);
        return this.centre(i, j);
      }
    }
    return null;
  }

  /** Whether a person can walk straight from a to b without touching anything blocked. */
  clear(a: Point, b: Point): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(d / (CELL * 0.4)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      if (!this.free(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /**
   * A way from a to b: the corners to walk to, b last (or the nearest place to b a person can stand).
   * Null if there's no way at all.
   */
  find(a: Point, b: Point): Point[] | null {
    // Somewhere in the middle of the pond, say: the nearest dry place on the way there from a.
    const end = this.nearestFree(b.x, b.z) ?? this.firstFree(b, a);
    if (!end) return null;
    const start = this.free(a.x, a.z) ? a : this.nearestFree(a.x, a.z, 2);
    if (!start) return null;
    if (this.clear(start, end)) return [end];
    const n = this.size;
    const [si, sj] = this.cellOf(start.x, start.z);
    const [ei, ej] = this.cellOf(end.x, end.z);
    const goal = ej * n + ei;
    const cost = new Float32Array(n * n).fill(Infinity);
    const from = new Int32Array(n * n).fill(-1);
    const done = new Uint8Array(n * n);
    const heap = new Heap();
    const guess = (i: number, j: number) => {
      const dx = Math.abs(i - ei);
      const dz = Math.abs(j - ej);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    const first = sj * n + si;
    cost[first] = 0;
    heap.push(first, guess(si, sj));
    let found = false;
    while (heap.size > 0) {
      const at = heap.pop();
      if (done[at]) continue;
      done[at] = 1;
      if (at === goal) {
        found = true;
        break;
      }
      const i = at % n;
      const j = (at - i) / n;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di;
          const nj = j + dj;
          if (!this.open(ni, nj)) continue;
          // No cutting corners past something solid.
          if (di && dj && (!this.open(i + di, j) || !this.open(i, j + dj))) continue;
          const next = nj * n + ni;
          const c = cost[at] + (di && dj ? Math.SQRT2 : 1);
          if (c >= cost[next]) continue;
          cost[next] = c;
          from[next] = at;
          heap.push(next, c + guess(ni, nj));
        }
      }
    }
    if (!found) return null;
    // Back from the goal, then straightened: from each corner, as far along as can be seen.
    const cells: Point[] = [];
    for (let at = goal; at !== -1 && at !== first; at = from[at]) {
      const i = at % n;
      cells.push(this.centre(i, (at - i) / n));
    }
    cells.reverse();
    if (cells.length === 0) return [end];
    cells[cells.length - 1] = end;
    const path: Point[] = [];
    let from0: Point = start;
    let k = 0;
    while (k < cells.length) {
      let far = k;
      for (let m = cells.length - 1; m > k; m--) {
        if (this.clear(from0, cells[m])) {
          far = m;
          break;
        }
      }
      path.push(cells[far]);
      from0 = cells[far];
      k = far + 1;
    }
    return path;
  }
}

/** A small binary heap of square numbers by their estimated cost, cheapest first. */
class Heap {
  private items: number[] = [];
  private keys: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: number, key: number): void {
    const { items, keys } = this;
    items.push(item);
    keys.push(key);
    let i = items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      items[i] = items[p];
      keys[i] = keys[p];
      i = p;
    }
    items[i] = item;
    keys[i] = key;
  }
  pop(): number {
    const { items, keys } = this;
    const top = items[0];
    const lastItem = items.pop()!;
    const lastKey = keys.pop()!;
    if (items.length > 0) {
      let i = 0;
      const n = items.length;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && keys[r] < keys[l] ? r : l;
        if (keys[c] >= lastKey) break;
        items[i] = items[c];
        keys[i] = keys[c];
        i = c;
      }
      items[i] = lastItem;
      keys[i] = lastKey;
    }
    return top;
  }
}
