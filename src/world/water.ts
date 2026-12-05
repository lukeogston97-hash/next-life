// The pond's water: a still surface with small moving ripples. It reflects the sky (and the dark line of
// the trees round the clearing) more at a low angle, and shows the muddy bottom where it's shallow.
// The sky reflection is worked out in the shader from the sky's own colours, so it costs no extra drawing.
import * as THREE from 'three/webgpu';
import { POND, WATER_LEVEL, pondEdge } from '../sim/land';
import type { SkyLighting, SkyUniforms } from './sky';
import { landUV } from './terrain';
import { T } from './tsl';

const { Fn, cameraPosition, dot, exp, float, max, mix, mx_noise_float, normalize, positionWorld, pow, reflect, smoothstep, texture, time, vec2, vec3 } = T;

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
  const fresnel = float(0.02).add(float(0.98).mul(pow(float(1).sub(max(dot(ripple, view), 0.0)), 5.0)));
  const r = reflect(view.negate(), ripple);
  // What the water reflects: sky above, the dark tree line low down, the haze in between.
  const flat = normalize(vec3(r.x, 0.0, r.z).add(vec3(0.0001, 0, 0)));
  const horizon = mix(lighting.fogAway, lighting.fogSun, smoothstep(-0.25, 1.0, dot(flat, lighting.sunFlat)));
  const skyColour = mix(horizon, lighting.zenith, smoothstep(0.12, 0.75, r.y));
  // The trees round the clearing stand about 20 degrees above the water: crowns of uneven height.
  const around = vec2(r.x, r.z).normalize();
  const crowns = mx_noise_float(around.mul(9.0)).mul(0.04).add(mx_noise_float(around.mul(23.0)).mul(0.015));
  // Leaves in sun and shade, as bright as the trees themselves look, with a little haze.
  const treeLit = vec3(0.045, 0.055, 0.035).mul(sky.sunLight.mul(0.3).add(lighting.ambient.mul(0.6)));
  const treeLine = mix(treeLit, horizon, 0.04);
  const reflected = mix(treeLine, skyColour, smoothstep(0.24, 0.44, r.y.sub(crowns)));
  const glint = pow(max(dot(r, normalize(sky.sunDir)), 0.0), 420.0).mul(sky.sunLight).mul(1.6);

  // The water itself: clear and muddy where it's shallow, dark green-brown where it's deep.
  const murk = float(1).sub(exp(depth.mul(-2.2)));
  const body = mix(vec3(0.15, 0.13, 0.085), vec3(0.03, 0.045, 0.036), murk);
  mat.colorNode = body.mul(float(1).sub(fresnel));
  mat.emissiveNode = reflected.mul(fresnel).add(glint);
  mat.opacityNode = mix(smoothstep(0.0, 0.5, depth).mul(0.85), float(1), fresnel).mul(smoothstep(0.0, 0.04, depth));

  const mesh = new THREE.Mesh(pondGeometry(), mat);
  mesh.name = 'pond';
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}
