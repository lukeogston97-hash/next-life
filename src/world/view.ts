// The world: sets up three.js, loads what the world needs, and draws it every frame with the sky
// following the world clock. On the home screen the camera drifts round the clearing; in the
// playable test it follows your person (src/world/player.ts).
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const {densityFogFactor, fog } = T;
import { skyAt } from '../sim/sky';
import { driftCamera, makeHomeCamera } from './camera';
import { makeGrass } from './grass';
import { BIG_TREE, rockSpots, solidsFrom, treeSpots } from '../sim/layout';
import { Player, makePlayInput, type PlayInput, type View } from './player';
import type { Quality } from './quality';
import { loadRockShapes, makeRocks } from './rocks';
import { SkyLighting, makeSkyDome, makeSkyUniforms } from './sky';
import { makeGround, makeLandTexture } from './terrain';
import { makeTrees } from './trees';
import { makeWater } from './water';

const ASSETS = `${import.meta.env.BASE_URL}assets/`;

export interface WorldView {
  canvas: HTMLCanvasElement;
  /** WebGPU or WebGL 2, for the checks. */
  backend: string;
  /** The controls write into this while playing. */
  input: PlayInput;
  /** From the home screen into the world, and back. */
  enterPlay(): void;
  leavePlay(): void;
  /** Switches first and third person, and says which it is now. */
  toggleView(): View;
  view(): View;
  /** Where you are, for the checks. */
  where(): { mode: 'home' | 'play'; view: View; x: number; z: number; yaw: number };
  dispose(): void;
}

export interface StartOptions {
  quality: Quality;
  /** Draw with WebGL 2 even where WebGPU works. */
  forceWebGL?: boolean;
  clock: () => Date;
  /** 0 to 1 as things load. */
  onProgress?: (share: number) => void;
  /** Called once the world has been drawn and is ready to be seen. */
  onReady?: () => void;
}

export async function startWorld(host: HTMLElement, opts: StartOptions): Promise<WorldView> {
  const { quality, clock } = opts;
  const progress = makeProgress(opts.onProgress);

  const renderer = new THREE.WebGPURenderer({
    antialias: quality.antialias,
    powerPreference: 'high-performance',
    alpha: false,
    forceWebGL: !!opts.forceWebGL,
  });
  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = quality.shadowSize > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let pixelRatio = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
  const canvas = renderer.domElement;
  canvas.className = 'world';
  host.appendChild(canvas);
  progress.step(0.1);

  // Everything the world needs from the network, loaded together.
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.getMaxAnisotropy?.() ?? 4);
  const load = async (file: string, color: boolean, repeat = true) => {
    const t = await loader.loadAsync(ASSETS + file);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    progress.tick();
    return t;
  };
  progress.expect(10);
  const [grass, dirt, dirtNormal, barkColor, barkNormal, barkOrm, oak, ash, aspen, rockShapes] = await Promise.all([
    load('ground/grass_color.jpg', true),
    load('ground/dirt_color.jpg', true),
    load('ground/dirt_normal.jpg', false),
    load('bark/oak_color.jpg', true),
    load('bark/oak_normal.jpg', false),
    load('bark/oak_orm.jpg', false),
    load('leaves/oak.webp', true, false),
    load('leaves/ash.webp', true, false),
    load('leaves/aspen.webp', true, false),
    loadRockShapes(ASSETS + 'rocks/rocks.glb').then((r) => (progress.tick(), r)),
  ]);

  const scene = new THREE.Scene();
  const sky = makeSkyUniforms();
  const lighting = new SkyLighting(sky, quality.shadowSize);
  scene.add(makeSkyDome(sky));
  scene.add(lighting.key, lighting.key.target, lighting.hemi);
  scene.fogNode = fog(lighting.fogColor(), densityFogFactor(lighting.fogDensity));

  const land = makeLandTexture();
  scene.add(makeGround(quality.terrainStep, land, { grass, dirt, dirtNormal }));
  scene.add(makeWater(land, sky, lighting));
  const grassField = makeGrass(quality.grassSide, quality.grassSize, land, sky);
  scene.add(grassField.mesh);
  const trees = makeTrees(treeSpots(), quality.farTrees, { barkColor, barkNormal, barkOrm, leaves: { oak, ash, aspen } }, sky);
  scene.add(trees.group);
  const rocks = rockSpots();
  scene.add(makeRocks(rocks, rockShapes));
  const solids = solidsFrom(trees.shown, rocks);

  // You, for the playable test: starting in the meadow, facing the big tree.
  const input = makePlayInput();
  const START = { x: -7, z: 17 };
  const player = new Player(START.x, START.z, Math.atan2(START.x - BIG_TREE.x, START.z - BIG_TREE.z));
  scene.add(player.root);
  let mode: 'home' | 'play' = 'home';

  const camera = makeHomeCamera();
  const startMs = performance.now();
  const place = () => {
    const seconds = (performance.now() - startMs) / 1000 + 37;
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    if (mode === 'play') player.placeCamera(camera, w / h);
    else driftCamera(camera, seconds, w / h);
    grassField.follow(camera.position.x, camera.position.z);
    sky.pixelAngle.value = (camera.fov * Math.PI) / 180 / Math.max(1, h * pixelRatio);
  };
  let skyTimer = -1;
  const updateSky = () => {
    const now = clock();
    lighting.update(skyAt(now), now);
    renderer.toneMappingExposure = lighting.exposure;
  };
  updateSky();
  place();
  progress.step(0.9);

  // Build every shader before the first frame, so it doesn't stutter as it starts (the body too).
  player.root.visible = true;
  await renderer.compileAsync(scene, camera);
  player.root.visible = false;
  progress.step(1);

  const onResize = () => {
    renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  // If frames are slow, draw at a lower sharpness (never below 0.75), and back up when they recover.
  let frames = 0;
  let windowStart = performance.now();
  let slowWindows = 0;
  let fastWindows = 0;
  const adapt = (now: number) => {
    frames++;
    const elapsed = now - windowStart;
    if (elapsed < 2000) return;
    const fps = (frames * 1000) / elapsed;
    frames = 0;
    windowStart = now;
    const top = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    if (fps < 40) {
      slowWindows++;
      fastWindows = 0;
      if (slowWindows >= 1 && pixelRatio > 0.75) {
        pixelRatio = Math.max(0.75, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio);
        slowWindows = 0;
      }
    } else if (fps > 57) {
      fastWindows++;
      slowWindows = 0;
      if (fastWindows >= 3 && pixelRatio < top) {
        pixelRatio = Math.min(top, pixelRatio + 0.25);
        renderer.setPixelRatio(pixelRatio);
        fastWindows = 0;
      }
    }
  };

  let drawn = 0;
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (mode === 'play') player.update(input, dt, solids);
    if (now - skyTimer > 1000) {
      skyTimer = now;
      updateSky();
    }
    place();
    renderer.render(scene, camera);
    adapt(now);
    drawn++;
    if (drawn === 3) opts.onReady?.();
  });

  return {
    canvas,
    backend,
    input,
    enterPlay() {
      mode = 'play';
      Object.assign(input, makePlayInput());
      player.setView(player.view);
      player.update(input, 0, solids);
    },
    leavePlay() {
      mode = 'home';
      Object.assign(input, makePlayInput());
      player.root.visible = false;
    },
    toggleView() {
      player.setView(player.view === 'first' ? 'third' : 'first');
      player.update(input, 0, solids);
      return player.view;
    },
    view: () => player.view,
    where: () => ({ mode, view: player.view, ...player.position, yaw: player.yaw }),
    dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      canvas.remove();
    },
  };
}

function makeProgress(cb?: (share: number) => void) {
  let base = 0;
  let span = 0;
  let total = 1;
  let done = 0;
  const report = (v: number) => cb?.(Math.min(1, Math.max(0, v)));
  return {
    step(v: number) {
      base = v;
      span = 0;
      report(v);
    },
    expect(n: number) {
      total = Math.max(1, n);
      done = 0;
      span = 0.7;
    },
    tick() {
      done++;
      report(base + (span * done) / total);
    },
  };
}
