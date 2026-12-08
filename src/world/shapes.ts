// Making the world's stylised shapes in code (the look: docs/design/world-look.md). Simple pieces (cones,
// tubes, lumpy balls) are placed and painted into one shape with colours in its points, no textures,
// and a sway weight for the wind. Trees, rocks, logs, sticks, pebbles and ferns are all made this way.
import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import world from '../../content/world.json';

/** The world's colours (content/world.json, look). */
export const LOOK = world.look;

/** A colour from content/world.json, ready to draw with. */
export function colour(hex: string): THREE.Color {
  return new THREE.Color(hex);
}

/** Paints one point: where it is and which way it faces (after placing), into out. */
export type Paint = (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void;

export interface AddOptions {
  /** How much the point moves in the wind, 0 to 1 (0 if not given). */
  sway?: (p: THREE.Vector3) => number;
  /** Changes the way a point faces, for softer shading (after placing). */
  bend?: (p: THREE.Vector3, n: THREE.Vector3) => void;
  /** Flat faces, for a cut, faceted look (rocks). */
  flat?: boolean;
}

/** Collects pieces into one shape. */
export class ShapeBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private wind: number[] = [];

  /** Adds a piece, placed by m and painted point by point. */
  add(piece: THREE.BufferGeometry, m: THREE.Matrix4, paint: Paint, opts: AddOptions = {}): void {
    const g = piece.index ? piece.toNonIndexed() : piece.clone();
    g.applyMatrix4(m);
    if (opts.flat) {
      g.deleteAttribute('normal');
      g.computeVertexNormals();
    }
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i).normalize();
      opts.bend?.(p, n);
      paint(p, n, c);
      this.pos.push(p.x, p.y, p.z);
      this.nrm.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
      this.wind.push(opts.sway ? opts.sway(p) : 0);
    }
    g.dispose();
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  /** The finished shape. fitHeight scales it so it stands that high, from 0 up. */
  build(fitHeight?: number): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('sway', new THREE.Float32BufferAttribute(this.wind, 1));
    if (fitHeight) {
      geo.computeBoundingBox();
      const top = geo.boundingBox!.max.y;
      if (top > 0) geo.scale(fitHeight / top, fitHeight / top, fitHeight / top);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

/**
 * A ball about 1 across with soft lumps, so crowns and bushes don't look like perfect spheres.
 * detail 0 is very simple (20 triangles), 1 is 80, 2 is 320.
 */
export function lumpyBall(detail: number, seed: number, lumps = 0.12): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(0.5, detail);
  base.deleteAttribute('uv');
  const g = mergeVertices(base);
  base.dispose();
  const a = seed * 1.7;
  const P = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const d = v.clone().normalize();
    const bump = 1 + lumps * (Math.sin(d.x * 3.3 + a) * Math.sin(d.y * 2.9 + a * 0.7) + 0.6 * Math.sin(d.z * 4.1 + d.x * 1.9 + a * 1.3));
    v.copy(d).multiplyScalar(0.5 * bump);
    P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Smoothstep, for painting. */
export function ease(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** A matrix from a place, a turn (x, y, z angles) and a size. */
export function place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
}

/** A matrix that stands a piece (made along y, centred) between two points, with a size across. */
export function between(a: THREE.Vector3, b: THREE.Vector3, across = 1): THREE.Matrix4 {
  const along = new THREE.Vector3().subVectors(b, a);
  const length = along.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(across, length, across));
}
