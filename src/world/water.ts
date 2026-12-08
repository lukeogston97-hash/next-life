// The pond's water, in the bright, stylised look: clear turquoise in the shallows, deep blue in the middle,
// a soft line of foam round the edge, small moving ripples and sparkles in the sun. It reflects the sky
// a little more at a low angle. The reflection is worked out in the shader from the sky's own colours,
// so it costs no extra drawing.
import * as THREE from 'three/webgpu';
import { POND, WATER_LEVEL, pondEdge } from '../sim/land';
import type { SkyLighting, SkyUniforms } from './sky';
import { landUV } from './terrain';
import { T } from './tsl';
import { LOOK, colour } from './shapes';

const { Fn, cameraPosition, dot, float, max, mix, mx_noise_float, normalize, positionWorld, pow, reflect, smoothstep, texture, time, vec2, vec3 } = T;

const rgb = (hex: string) => {
  const c = colour(hex);
  return vec3(c.r, c.g, c.b);
};

const RINGS = 14;
const SEGMENTS = 96;

/** A disc the shape of the pond, a little bigger so its edge runs under the bank. */
function pondGeometry(): THREE.BufferGeometry {
  const pos: number[] = [POND.x, WATER_LEVEL, POND.z];
  for (let r = 1; r <= RINGS; r++) {
    const t = r / RINGS;
    for (let s = 0; s < SEGMENTS; s++) {
      const a = (s / SEGMENTS) * Math.PI * 2;
      const d = pondEdge(a) * 1.12 * t;
      pos.push(POND.x + Math.cos(a) * d, WATER_LEVEL, POND.z + Math.sin(a) * d);
    }
  }
  const idx: number[] = [];
  const ring = (r: number, s: number) => 1 + (r - 1) * SEGMENTS + (s % SEGMENTS);
  for (let s = 0; s < SEGMENTS; s++) idx.push(0, ring(1, s + 1), ring(1, s));
  for (let r = 1; r < RINGS; r++) {
    for (let s = 0; s < SEGMENTS; s++) {
      const a = ring(r, s);
      const b = ring(r, s + 1);
      const c = ring(r + 1, s);
      const d = ring(r + 1, s + 1);
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

export function makeWater(land: THREE.DataTexture, sky: SkyUniforms, lighting: SkyLighting): THREE.Mesh {
  // Lambert: lit and shadowed, but with no shine of its own; the shader's reflection is the only shine.
  const mat = new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false });
  const xz = positionWorld.xz;
  const depth = max(float(WATER_LEVEL).sub(texture(land, landUV(xz)).r), 0.0);

  // Ripples: slopes from two layers of moving noise.
  const ripple = Fn(() => {
    const e = float(0.06);
    // Small wind ripples on still water: two fine layers drifting different ways.
    const h = (p: any) =>
      mx_noise_float(p.mul(1.8).add(vec2(time.mul(0.16), time.mul(0.09))))
        .mul(0.5)
        .add(mx_noise_float(p.mul(4.6).sub(vec2(time.mul(0.23), time.mul(-0.17)))).mul(0.22));
    const h0 = h(xz);
    const dx = h(xz.add(vec2(e, 0))).sub(h0).div(e);
    const dz = h(xz.add(vec2(0, e))).sub(h0).div(e);
    return normalize(vec3(dx.mul(-0.011), 1.0, dz.mul(-0.011)));
  })();

  const view = normalize(cameraPosition.sub(positionWorld));
  const fresnel = float(0.02).add(float(0.6).mul(pow(float(1).sub(max(dot(ripple, view), 0.0)), 5.0)));
  const r = reflect(view.negate(), ripple);
  // What the water reflects: the sky, the haze low down.
  const flat = normalize(vec3(r.x, 0.0, r.z).add(vec3(0.0001, 0, 0)));
  const horizon = mix(lighting.fogAway, lighting.fogSun, smoothstep(-0.25, 1.0, dot(flat, lighting.sunFlat)));
  const skyColour = mix(horizon, lighting.zenith, smoothstep(0.12, 0.75, r.y));
  // Sparkles where the ripples catch the sun.
  const glint = pow(max(dot(r, normalize(sky.sunDir)), 0.0), 260.0).mul(sky.sunLight).mul(1.4);

  // The water itself: turquoise where it's shallow, deep blue in the middle.
  const deep = smoothstep(0.05, 1.3, depth);
  const body = mix(rgb(LOOK.water.shallow), rgb(LOOK.water.deep), deep);
  // A soft line of foam round the edge, moving a little.
  const wobble = mx_noise_float(xz.mul(1.6).add(vec2(time.mul(0.12), time.mul(-0.08)))).mul(0.035);
  const foam = smoothstep(0.09, 0.03, depth.add(wobble)).mul(smoothstep(0.0, 0.012, depth));
  mat.colorNode = mix(body, rgb(LOOK.water.foam), foam.mul(0.85)).mul(float(1).sub(fresnel.mul(0.6)));
  mat.emissiveNode = skyColour.mul(fresnel).add(glint);
  mat.opacityNode = mix(mix(0.72, 0.94, deep), float(1), foam.max(fresnel)).mul(smoothstep(0.0, 0.02, depth));

  const mesh = new THREE.Mesh(pondGeometry(), mat);
  mesh.name = 'pond';
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}
