// The sky, and the light it gives: the real sun, moon and stars for the world clock.
// The day sky is the Preetham model with clouds, from three.js's SkyMesh (MIT), with night added:
// a dark blue sky, twilight glow, stars turning with the real sidereal time, and the moon with its real phase.
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const {Fn, Loop, If, acos, add, cameraPosition, clamp, cos, dot, exp, float, floor, fract, hash, length, max, min, mix, modelViewProjection, mul, mx_noise_float, normalize, positionWorld, pow, sin, smoothstep, sqrt, step, sub, time, uniform, varyingProperty, vec2, vec3, vec4 } = T;
import type { SkyState } from '../sim/sky';
import { exposureFor, lightLevels } from '../sim/sky';
import { WORLD_LAT, WORLD_LNG } from '../sim/clock';

const TURBIDITY = 3.2;
const RAYLEIGH = 1.4;
const MIE = 0.005;
const MIE_G = 0.8;
const CLOUD_COVER = 0.38;

export function makeSkyUniforms() {
  return {
    sunDir: uniform(new THREE.Vector3(0, 1, 0)),
    moonDir: uniform(new THREE.Vector3(0, -1, 0)),
    day: uniform(1),
    night: uniform(0),
    twilight: uniform(0),
    moonUp: uniform(0),
    moonLit: uniform(0),
    starRot: uniform(new THREE.Matrix3()),
    pixelAngle: uniform(0.001),
    /** Sunlight colour times strength, for grass and leaves glowing against the light. */
    sunLight: uniform(new THREE.Color(1, 1, 1)),
    /** Under the trees eyes adjust to the shade; this keeps the sky from glaring white then. */
    skyDim: uniform(1),
  };
}

export type SkyUniforms = ReturnType<typeof makeSkyUniforms>;

/** The sky dome: a big box drawn behind everything. */
export function makeSkyDome(u: SkyUniforms): THREE.Mesh {
  const material = new THREE.NodeMaterial();
  const vSunDirection = varyingProperty('vec3');
  const vSunE = varyingProperty('float');
  const vBetaR = varyingProperty('vec3');
  const vBetaM = varyingProperty('vec3');

  const turbidity = float(TURBIDITY);
  const rayleigh = float(RAYLEIGH);
  const mieCoefficient = float(MIE);
  const mieDirectionalG = float(MIE_G);

  material.vertexNode = Fn(() => {
    const e = float(2.718281828459045);
    const totalRayleigh = vec3(5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5);
    const MieConst = vec3(1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14);
    const cutoffAngle = float(1.6110731556870734);
    const steepness = float(1.5);
    const EE = float(1000.0);
    const sunDirection = normalize(u.sunDir);
    vSunDirection.assign(sunDirection);
    const zenithAngleCos = clamp(sunDirection.y, -1, 1);
    vSunE.assign(EE.mul(max(0.0, float(1.0).sub(pow(e, cutoffAngle.sub(acos(zenithAngleCos)).div(steepness).negate())))));
    vBetaR.assign(totalRayleigh.mul(rayleigh));
    const c = float(0.2).mul(turbidity).mul(10e-18);
    const totalMie = float(0.434).mul(c).mul(MieConst);
    vBetaM.assign(totalMie.mul(mieCoefficient));
    const position = modelViewProjection;
    position.z.assign(position.w);
    return position;
  })();

  // Gradient noise for the clouds (same as SkyMesh).
  const gradient = Fn(([i]: [any]) => {
    const p = fract(i.xyx.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
    p.addAssign(dot(p, p.yzx.add(33.33)));
    return fract(p.xx.add(p.yz).mul(p.zy)).mul(2.0).sub(1.0);
  }, { i: 'vec2', return: 'vec2' } as any);
  const noise = Fn(([p]: [any]) => {
    const i = floor(p);
    const f = fract(p);
    const w = f.mul(f).mul(f).mul(f.mul(f.mul(6.0).sub(15.0)).add(10.0));
    const a = dot(gradient(i), f);
    const b = dot(gradient(i.add(vec2(1.0, 0.0))), f.sub(vec2(1.0, 0.0)));
    const c = dot(gradient(i.add(vec2(0.0, 1.0))), f.sub(vec2(0.0, 1.0)));
    const d = dot(gradient(i.add(vec2(1.0, 1.0))), f.sub(vec2(1.0, 1.0)));
    return mix(mix(a, b, w.x), mix(c, d, w.x), w.y).mul(1.6);
  }, { p: 'vec2', return: 'float' } as any);
  const fbm = Fn(([position, drift]: [any, any]) => {
    const p = vec2(position).toVar();
    const result = float(0.0).toVar();
    const amplitude = float(1.0).toVar();
    Loop(4, () => {
      result.addAssign(amplitude.mul(noise(p)));
      amplitude.mulAssign(0.5);
      p.mulAssign(2.0).addAssign(drift);
    });
    return result;
  }, { position: 'vec2', drift: 'vec2', return: 'float' } as any);

  // One layer of stars: a lattice over the sky, a star in some of its cells.
  const starLayer = (dir: any, scale: number, keep: number, gain: number) => {
    const p = dir.mul(scale);
    const cell = floor(p);
    const f = p.sub(cell);
    const c = cell.add(4096.0);
    const seed = c.x.toUint().mul(73856093).bitXor(c.y.toUint().mul(19349663)).bitXor(c.z.toUint().mul(83492791));
    const h0 = hash(seed);
    const present = step(keep, h0);
    const jitter = vec3(hash(seed.add(1)), hash(seed.add(2)), hash(seed.add(3))).mul(0.6).add(0.2);
    const d = length(f.sub(jitter));
    // At least about one pixel wide, so stars don't flicker as the camera moves.
    const radius = max(float(0.05), u.pixelAngle.mul(scale).mul(0.75));
    const core = exp(d.div(radius).pow(2).negate());
    const bright = pow(hash(seed.add(4)), 9).mul(7).add(0.12).mul(gain);
    const tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.86, 0.72), hash(seed.add(5)));
    const twinkle = sin(time.mul(hash(seed.add(6)).mul(2.5).add(1.0)).add(h0.mul(90))).mul(0.22).add(0.78);
    return tint.mul(core.mul(bright).mul(twinkle).mul(present));
  };

  material.colorNode = Fn(() => {
    const pi = float(3.141592653589793);
    const rayleighZenithLength = float(8.4e3);
    const mieZenithLength = float(1.25e3);
    const sunAngularDiameterCos = float(0.9999566769464484);
    const THREE_OVER_SIXTEENPI = float(0.05968310365946075);
    const ONE_OVER_FOURPI = float(0.07957747154594767);

    const direction = normalize(positionWorld.sub(cameraPosition));
    const zenithAngle = acos(max(0.0, direction.y));
    const inverse = float(1.0).div(cos(zenithAngle).add(float(0.15).mul(pow(float(93.885).sub(zenithAngle.mul(180.0).div(pi)), -1.253))));
    const sR = rayleighZenithLength.mul(inverse);
    const sM = mieZenithLength.mul(inverse);
    const Fex = exp(mul(vBetaR, sR).add(mul(vBetaM, sM)).negate());
    const cosTheta = dot(direction, vSunDirection);
    const cc = cosTheta.mul(0.5).add(0.5);
    const rPhase = THREE_OVER_SIXTEENPI.mul(float(1.0).add(pow(cc, 2.0)));
    const betaRTheta = vBetaR.mul(rPhase);
    const g2 = pow(mieDirectionalG, 2.0);
    const inv = float(1.0).div(pow(float(1.0).sub(float(2.0).mul(mieDirectionalG).mul(cosTheta)).add(g2), 1.5));
    const mPhase = ONE_OVER_FOURPI.mul(float(1.0).sub(g2)).mul(inv);
    const betaMTheta = vBetaM.mul(mPhase);
    const Lin = pow(vSunE.mul(add(betaRTheta, betaMTheta).div(add(vBetaR, vBetaM))).mul(sub(1.0, Fex)), vec3(1.5)).toVar();
    Lin.mulAssign(mix(vec3(1.0), pow(vSunE.mul(add(betaRTheta, betaMTheta).div(add(vBetaR, vBetaM))).mul(Fex), vec3(1.0 / 2.0)), clamp(pow(sub(1.0, vSunDirection.y), 5.0), 0.0, 1.0)));
    const L0 = vec3(0.1).mul(Fex);
    const sundisc = clamp(cosTheta.sub(sunAngularDiameterCos).mul(50000.0), 0.0, 1.0);
    const sundiscColor = min(vSunE.mul(Fex), 80.0).mul(760.0).mul(sundisc);
    const texColor = add(Lin, L0).mul(0.04).add(sundiscColor).add(vec3(0.0, 0.0003, 0.00075)).toVar();

    // Night, twilight and the moonlit sky.
    const up = max(direction.y, 0.0);
    texColor.addAssign(mix(vec3(0.012, 0.019, 0.04), vec3(0.0018, 0.0034, 0.009), sqrt(up)).mul(u.night));
    const toMoon = dot(direction, u.moonDir);
    texColor.addAssign(vec3(0.012, 0.02, 0.045).mul(u.moonUp).mul(mix(0.35, 1.0, pow(max(toMoon, 0.0), 6.0))));
    const sunFlat = normalize(vec3(u.sunDir.x, 0.0, u.sunDir.z).add(vec3(0.0001, 0.0, 0.0)));
    const dirFlat = normalize(vec3(direction.x, 0.0, direction.z).add(vec3(0.0001, 0.0, 0.0)));
    const facing = dot(dirFlat, sunFlat).mul(0.5).add(0.5);
    const glow = vec3(0.55, 0.2, 0.06).mul(pow(facing, 3.0)).mul(exp(up.mul(-6.0))).mul(0.35)
      .add(vec3(0.035, 0.06, 0.14).mul(mix(1.0, 0.55, up)));
    texColor.addAssign(glow.mul(u.twilight));

    // Stars, turning with the real sky, fading near the horizon and by day.
    const starDir = u.starRot.mul(direction);
    const starsUp = smoothstep(0.0, 0.22, direction.y);
    const stars = starLayer(starDir, 210, 0.972, 0.5).add(starLayer(starDir, 480, 0.955, 0.16));
    texColor.addAssign(stars.mul(starsUp).mul(u.night));

    // The moon: a lit sphere, so its phase and the way it faces are real.
    const moonR = float(0.0105);
    const perp = direction.sub(u.moonDir.mul(toMoon)).div(moonR);
    const r2 = dot(perp, perp);
    const inDisc = smoothstep(1.0, 0.86, r2).mul(step(0.0, toMoon));
    const nz = sqrt(max(sub(1.0, r2), 0.0));
    const moonNormal = perp.sub(u.moonDir.mul(nz));
    const lit = max(dot(moonNormal, normalize(u.sunDir)), 0.0);
    const maria = smoothstep(-0.35, 0.45, mx_noise_float(perp.mul(1.6).add(vec3(3.1, 1.7, 0.4))));
    const albedo = mix(0.5, 0.92, maria);
    const moonAbove = smoothstep(-0.02, 0.03, u.moonDir.y);
    const moonColor = vec3(1.0, 0.96, 0.88).mul(albedo).mul(lit.mul(1.4).add(0.012));
    texColor.addAssign(moonColor.mul(inDisc).mul(moonAbove).mul(mix(0.35, 1.0, u.night.max(u.twilight))));
    const moonHalo = exp(acos(clamp(toMoon, -1.0, 1.0)).mul(-30.0)).mul(0.05).mul(u.moonLit).mul(moonAbove);
    texColor.addAssign(vec3(0.7, 0.78, 0.92).mul(moonHalo).mul(u.night.max(u.twilight.mul(0.5))));

    // Clouds, lit by the sun by day and faintly by the moon at night.
    const cloudScale = float(0.0002);
    const cloudSpeed = float(0.00002);
    const cloudCoverage = float(CLOUD_COVER);
    const cloudDensity = float(0.45);
    const cloudElevation = float(0.5);
    If(direction.y.greaterThan(0.0), () => {
      const elevation = mix(1.0, 0.1, cloudElevation);
      const cloudUV = direction.xz.div(direction.y.mul(elevation)).toVar();
      cloudUV.mulAssign(cloudScale);
      cloudUV.addAssign(time.mul(cloudSpeed));
      const evolve = time.mul(cloudSpeed).mul(300.0);
      const cloudNoise = fbm(cloudUV.mul(1000.0), evolve).mul(0.7).add(0.5).clamp(0.0, 1.0).toVar();
      const region = noise(cloudUV.mul(300.0)).mul(0.37).add(0.5);
      const cov = clamp(cloudCoverage.add(region.sub(0.5).mul(0.6)), 0.0, 1.0);
      const threshold = sub(1.0, cov).toVar();
      const cloudMask = smoothstep(threshold, threshold.add(0.3), cloudNoise).toVar();
      const horizonFade = smoothstep(0.0, add(0.03, mul(0.06, cloudElevation)), direction.y);
      cloudMask.mulAssign(horizonFade);
      const dayFactor = smoothstep(-0.08, 0.3, vSunDirection.y);
      const sunColor = vSunE.mul(Fex).mul(0.22).mul(0.04).toVar();
      const skyAmbient = Lin.mul(0.04).add(vec3(0.0, 0.0003, 0.00075));
      const depth = max(0.0, cloudNoise.sub(threshold)).toVar();
      const beer = exp(depth.mul(-4.0)).toVar();
      const powder = sub(1.0, beer.mul(beer));
      const shade = mix(0.45, 1.0, beer.mul(powder).mul(2.6).clamp(0.0, 1.0));
      const silver = float(0.51).div(pow(sub(1.49, cosTheta.mul(1.4)), 1.5)).clamp(0.0, 3.0);
      const edge = cloudMask.mul(sub(1.0, cloudMask)).mul(4.0);
      const cloudColor = skyAmbient.add(sunColor.mul(shade)).toVar();
      cloudColor.addAssign(sunColor.mul(silver).mul(edge).mul(0.6));
      cloudColor.mulAssign(dayFactor.max(0.03));
      cloudColor.addAssign(vec3(0.006, 0.008, 0.013).mul(u.night).add(vec3(0.03, 0.034, 0.042).mul(u.moonUp).mul(shade)));
      const alpha = sub(1.0, exp(depth.mul(cloudDensity).mul(-12.0))).mul(horizonFade).toVar();
      texColor.subAssign(L0.mul(0.04).add(sundiscColor).mul(alpha));
      const cloudAerial = mix(texColor, cloudColor, Fex.max(u.night));
      texColor.assign(mix(texColor, cloudAerial, alpha));
    });

    return vec4(max(texColor, vec3(0.0)).mul(u.skyDim), 1.0);
  })();

  material.side = THREE.BackSide;
  material.depthWrite = false;
  material.fog = false;

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.name = 'sky';
  mesh.scale.setScalar(900);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

// ---- The same sky worked out on the CPU, for fog and ambient light colours. ----

type V3 = [number, number, number];

const TOTAL_RAYLEIGH: V3 = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST: V3 = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];

/** Sky colour (before exposure) looking in one direction. Matches the dome, without stars, moon or clouds. */
export function skyRadiance(dir: V3, sun: V3, levels: ReturnType<typeof lightLevels>, moon: V3): V3 {
  const sunY = Math.max(-1, Math.min(1, sun[1]));
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-(1.6110731556870734 - Math.acos(sunY)) / 1.5));
  const c = 0.2 * TURBIDITY * 10e-18;
  const betaR = TOTAL_RAYLEIGH.map((v) => v * RAYLEIGH) as V3;
  const betaM = MIE_CONST.map((v) => 0.434 * c * v * MIE) as V3;
  const zenith = Math.acos(Math.max(0, dir[1]));
  const inverse = 1 / (Math.cos(zenith) + 0.15 * Math.pow(93.885 - (zenith * 180) / Math.PI, -1.253));
  const sR = 8.4e3 * inverse;
  const sM = 1.25e3 * inverse;
  const cosTheta = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2];
  const rPhase = 0.05968310365946075 * (1 + Math.pow(cosTheta * 0.5 + 0.5, 2));
  const g2 = MIE_G * MIE_G;
  const mPhase = 0.07957747154594767 * (1 - g2) / Math.pow(1 - 2 * MIE_G * cosTheta + g2, 1.5);
  const out: V3 = [0, 0, 0];
  const up = Math.max(dir[1], 0);
  const sunFlat = norm2(sun[0], sun[2]);
  const dirFlat = norm2(dir[0], dir[2]);
  const facing = (sunFlat[0] * dirFlat[0] + sunFlat[1] * dirFlat[1]) * 0.5 + 0.5;
  const toMoon = Math.max(0, dir[0] * moon[0] + dir[1] * moon[1] + dir[2] * moon[2]);
  const nightLow: V3 = [0.012, 0.019, 0.04];
  const nightHigh: V3 = [0.0018, 0.0034, 0.009];
  const glowWarm: V3 = [0.55, 0.2, 0.06];
  const glowBlue: V3 = [0.035, 0.06, 0.14];
  const moonSky: V3 = [0.012, 0.02, 0.045];
  for (let k = 0; k < 3; k++) {
    const fex = Math.exp(-(betaR[k] * sR + betaM[k] * sM));
    const ratio = (betaR[k] * rPhase + betaM[k] * mPhase) / (betaR[k] + betaM[k]);
    let lin = Math.pow(sunE * ratio * (1 - fex), 1.5);
    lin *= lerp(1, Math.pow(sunE * ratio * fex, 0.5), Math.min(1, Math.pow(1 - sun[1], 5)));
    let v = (lin + 0.1 * fex) * 0.04 + (k === 1 ? 0.0003 : k === 2 ? 0.00075 : 0);
    v += lerp(nightLow[k], nightHigh[k], Math.sqrt(up)) * levels.night;
    v += moonSky[k] * levels.moonUp * lerp(0.35, 1, Math.pow(toMoon, 6));
    v += (glowWarm[k] * Math.pow(facing, 3) * Math.exp(-6 * up) * 0.35 + glowBlue[k] * lerp(1, 0.55, up)) * levels.twilight;
    out[k] = Math.max(0, v);
  }
  return out;
}

function norm2(x: number, z: number): [number, number] {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ---- Turning the stars: local sidereal time for the world's place. ----

/** A matrix from local directions (+X east, +Y up, -Z north) to fixed sky directions. */
export function starRotation(date: Date, out: THREE.Matrix3, lat = WORLD_LAT, lng = WORLD_LNG): THREE.Matrix3 {
  const jd = date.getTime() / 86_400_000 + 2_440_587.5;
  const gmst = 280.46061837 + 360.98564736629 * (jd - 2_451_545.0);
  const lst = ((((gmst + lng) % 360) + 360) % 360) * (Math.PI / 180);
  const la = lat * (Math.PI / 180);
  const s = Math.sin(la);
  const c = Math.cos(la);
  // Celestial pole, the equator where it crosses the meridian, and east.
  const P = new THREE.Vector3(0, s, -c);
  const M0 = new THREE.Vector3(0, c, s);
  const E = new THREE.Vector3(1, 0, 0);
  const X = M0.clone().multiplyScalar(Math.cos(lst)).addScaledVector(E, -Math.sin(lst));
  const Y = new THREE.Vector3().crossVectors(P, X);
  return out.set(X.x, X.y, X.z, Y.x, Y.y, Y.z, P.x, P.y, P.z);
}

// ---- The lights that follow the sky. ----

/** In the forest by day: how much more light bounces about in the shade, and how much eyes open up. */
const FOREST_BOUNCE = 1.5;
const FOREST_EYES = 0.9;
/** Light bouncing up off the ground, out in the open and in the forest; and the forest's light from above. */
const GROUND_LIGHT = new THREE.Color(0.36, 0.31, 0.22);
const FOREST_GROUND = new THREE.Color(0.5, 0.43, 0.28);
const FOREST_LIGHT = new THREE.Color(1.0, 1.0, 0.8);

export class SkyLighting {
  readonly key = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xbcd2ff, 0x4a4236, 1);
  readonly fogSun = uniform(new THREE.Color());
  readonly fogAway = uniform(new THREE.Color());
  readonly fogDensity = uniform(0.006);
  readonly sunFlat = uniform(new THREE.Vector3(1, 0, 0));
  /** The sky straight up, for water to reflect. */
  readonly zenith = uniform(new THREE.Color());
  /** The ambient light's colour times its strength, for things that work out their own lighting. */
  readonly ambient = uniform(new THREE.Color());
  exposure = 0.5;
  /** 1 once it's dark (src/sim/sky.ts, lightLevels). */
  night = 0;
  /** How far into the forest the eye is, 0 to 1, eased so eyes take a moment to adjust. */
  private inForest = 0;
  private hemiBase = 1;
  private readonly hemiSky = new THREE.Color();
  private readonly hazeSun = new THREE.Color();
  private readonly hazeAway = new THREE.Color();
  private exposureBase = 0.5;
  private day = 0;

  constructor(private u: SkyUniforms, shadowSize: number) {
    this.key.castShadow = shadowSize > 0;
    if (shadowSize > 0) {
      const sh = this.key.shadow;
      sh.mapSize.set(shadowSize, shadowSize);
      const cam = sh.camera as THREE.OrthographicCamera;
      cam.left = -48;
      cam.right = 48;
      cam.top = 48;
      cam.bottom = -48;
      cam.near = 1;
      cam.far = 260;
      sh.bias = -0.0004;
      sh.normalBias = 0.04;
    }
  }

  /** Fog colour node: towards the sun it takes the sky's colour that way, and the other way round. */
  fogColor() {
    const flat = normalize(vec3(positionWorld.x.sub(cameraPosition.x), 0.0, positionWorld.z.sub(cameraPosition.z)).add(vec3(0.0001, 0.0, 0.0)));
    const t = smoothstep(-0.25, 1.0, dot(flat, this.sunFlat));
    return mix(this.fogAway, this.fogSun, t);
  }

  update(s: SkyState, date: Date) {
    const lv = lightLevels(s);
    const u = this.u;
    u.sunDir.value.set(...s.sunDir);
    u.moonDir.value.set(...s.moonDir);
    u.day.value = lv.day;
    u.night.value = lv.night;
    u.twilight.value = lv.twilight;
    u.moonUp.value = lv.moonUp;
    u.moonLit.value = s.moonLit;
    starRotation(date, u.starRot.value);

    // The key light is the sun by day and the moon by night.
    const alt = s.sunAltitude;
    const sunStrength = 3.0 * smoothstepN(-1.5, 9, alt);
    const sunColor = sunTint(alt);
    const moonStrength = 0.32 * s.moonLit * smoothstepN(0, 14, s.moonAltitude) * (1 - lv.day);
    const useSun = sunStrength >= moonStrength;
    const dir = useSun ? s.sunDir : s.moonDir;
    this.key.position.set(dir[0] * 120, dir[1] * 120, dir[2] * 120);
    this.key.target.position.set(0, 0, 0);
    this.key.intensity = Math.max(sunStrength, moonStrength);
    if (useSun) this.key.color.setRGB(...sunColor);
    else this.key.color.setRGB(0.62, 0.72, 1.0);
    this.key.visible = this.key.intensity > 0.0005;
    u.sunLight.value.setRGB(sunColor[0] * sunStrength, sunColor[1] * sunStrength, sunColor[2] * sunStrength);

    // Ambient light and fog take their colours from the sky itself.
    const zenith = skyRadiance([0, 1, 0], s.sunDir, lv, s.moonDir);
    this.zenith.value.setRGB(...zenith);
    const flat = norm2(s.sunDir[0], s.sunDir[2]);
    const toward: V3 = [flat[0] * 0.995, 0.1, flat[1] * 0.995];
    const away: V3 = [-flat[0] * 0.995, 0.1, -flat[1] * 0.995];
    const fogA = skyRadiance(toward, s.sunDir, lv, s.moonDir);
    const fogB = skyRadiance(away, s.sunDir, lv, s.moonDir);
    this.hazeSun.setRGB(...haze(fogA));
    this.hazeAway.setRGB(...haze(fogB));
    this.sunFlat.value.set(flat[0], 0, flat[1]);

    const zl = Math.max(1e-5, 0.2126 * zenith[0] + 0.7152 * zenith[1] + 0.0722 * zenith[2]);
    // Ambient light: mostly white, with a touch of the sky's colour (bluer at night).
    const tint = 0.3 + 0.5 * lv.night;
    this.hemiSky.setRGB(1 - tint + (tint * zenith[0]) / zl, 1 - tint + (tint * zenith[1]) / zl, 1 - tint + (tint * zenith[2]) / zl);
    this.hemiBase = 0.95 * lv.day + 0.55 * lv.twilight + (0.16 + 0.3 * lv.moonUp) * lv.night;
    this.exposureBase = exposureFor(s.sunAltitude);
    this.day = lv.day;
    this.night = lv.night;
    this.applyForest();
    // Light haze: the bright, stylised look wants the far trees clear, just a little softer.
    this.fogDensity.value = 0.0011 + 0.0012 * lv.night;
  }

  /**
   * Under the trees by day, light bounces about between the ground, trunks and leaves, and eyes
   * adjust to the shade: shade is softer and everything a little brighter than out in the open.
   * Called each frame with how deep in the forest the camera is (0 out in the open, 1 well in).
   */
  adapt(forest: number, dt: number): void {
    this.inForest += (forest - this.inForest) * (1 - Math.exp(-dt / 1.5));
    this.applyForest();
  }

  private applyForest(): void {
    const f = this.inForest * this.day;
    // Light bouncing off leaves and the dry floor is warmer than the open sky's.
    this.hemi.color.copy(this.hemiSky).lerp(FOREST_LIGHT, 0.6 * f);
    this.hemi.groundColor.copy(GROUND_LIGHT).lerp(FOREST_GROUND, f);
    this.hemi.intensity = this.hemiBase * (1 + FOREST_BOUNCE * f);
    this.ambient.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    const eyes = 1 + FOREST_EYES * f;
    this.exposure = this.exposureBase * eyes;
    // The sky and the haze stay as they look from the open, rather than glare.
    this.u.skyDim.value = 1 / eyes;
    this.fogSun.value.copy(this.hazeSun).multiplyScalar(1 / eyes);
    this.fogAway.value.copy(this.hazeAway).multiplyScalar(1 / eyes);
  }
}

/** Haze is greyer than the sky behind it, so far trees fade rather than turn blue. */
function haze(c: V3): V3 {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [lerp(c[0], l * 1.02, 0.45), lerp(c[1], l * 1.0, 0.45), lerp(c[2], l * 0.98, 0.45)];
}

function smoothstepN(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Sunlight colour by its height: deep orange at the horizon, white high up. */
function sunTint(alt: number): V3 {
  const stops: [number, V3][] = [
    [-2, [1.0, 0.36, 0.14]],
    [3, [1.0, 0.55, 0.3]],
    [10, [1.0, 0.76, 0.55]],
    [22, [1.0, 0.9, 0.78]],
    [45, [1.0, 0.97, 0.92]],
  ];
  if (alt <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (alt <= stops[i][0]) {
      const [a0, c0] = stops[i - 1];
      const [a1, c1] = stops[i];
      const t = (alt - a0) / (a1 - a0);
      return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
    }
  }
  return stops[stops.length - 1][1];
}

