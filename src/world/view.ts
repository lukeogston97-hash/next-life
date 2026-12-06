// The world: sets up three.js, loads what the world needs, and draws it every frame with the sky
// following the world clock. On the home screen the camera drifts round the clearing; on the creation
// screen it looks at the person being made; while playing it follows your person (src/world/player.ts).
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const {densityFogFactor, fog } = T;
import { skyAt } from '../sim/sky';
import { driftCamera, makeHomeCamera, stageCamera } from './camera';
import { makeCheckViews } from './checks';
import { makeGrass } from './grass';
import { fernSpots, forestAt, logSpots, pebbleSpots, rockSpots, solidsFrom, stickSpots, treeSpots } from '../sim/layout';
import { makeFerns } from './ferns';
import { makeLitter } from './litter';
import { makeLogs } from './logs';
import { Player, makePlayInput, type PlayInput, type View } from './player';
import type { Quality } from './quality';
import { loadRockShapes, makeRocks } from './rocks';
import { SkyLighting, makeSkyDome, makeSkyUniforms } from './sky';
import { drawnGround, makeGround, makeLandTexture } from './terrain';
import { inspectAlong, thingsFrom, type ThingKind } from '../sim/things';
import { makeTrees } from './trees';
import { makeWater } from './water';
import { Person } from './people/person';
import { loadPeople } from './people/assets';
import { Others } from './others';
import { ageNow, type Look } from '../sim/people';

const ASSETS = `${import.meta.env.BASE_URL}assets/`;

export type Mode = 'home' | 'create' | 'play';

/** You as the world needs you: your look, when you were made and where you are. */
export interface YouState {
  look: Look;
  born: number;
  x: number;
  z: number;
  yaw: number;
}

export interface WorldView {
  canvas: HTMLCanvasElement;
  /** WebGPU or WebGL 2, for the checks. */
  backend: string;
  /** The controls write into this while playing. */
  input: PlayInput;
  /** Everyone else, kept up to date from the server. */
  others: Others;
  /** The creation screen: a person standing in the meadow to look at while choosing. */
  showCreate(look: Look): Promise<void>;
  updateCreate(look: Look): void;
  /** Turns the person on the creation screen round (radians). */
  turnPreview(by: number): void;
  /** Into the world as your person, and back to the home screen. */
  enterPlay(you: YouState, now: number): Promise<void>;
  leavePlay(): void;
  /** Switches first and third person, and says which it is now. */
  toggleView(): View;
  view(): View;
  /** Where you are and what you're doing, each frame (for the server). */
  you(): { x: number; z: number; yaw: number; gait: number };
  /** The server put you back somewhere. */
  correct(x: number, z: number): void;
  /** Too tired to run (or not). */
  setCanRun(can: boolean): void;
  /** Where you are, for the checks. */
  where(): { mode: Mode; view: View; x: number; z: number; yaw: number };
  /** What's at a point on the screen (CSS pixels) and within reach of your eyes, as a kind of thing
   *  (src/sim/things.ts), or null. */
  inspect(x: number, y: number): ThingKind | null;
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
  const barkNames = ['oak', 'pine', 'birch'];
  const leafNames = ['oak', 'ash', 'aspen', 'pine'];
  progress.expect(5 + barkNames.length * 3 + leafNames.length);
  const loadBark = async (name: string) => {
    const [color, normal, orm] = await Promise.all([load(`bark/${name}_color.jpg`, true), load(`bark/${name}_normal.jpg`, false), load(`bark/${name}_orm.jpg`, false)]);
    return [name, { color, normal, orm }] as const;
  };
  const [grass, dirt, dirtNormal, barks, leafList, rockShapes, frond] = await Promise.all([
    load('ground/grass_color.jpg', true),
    load('ground/dirt_color.jpg', true),
    load('ground/dirt_normal.jpg', false),
    Promise.all(barkNames.map(loadBark)),
    Promise.all(leafNames.map(async (n) => [n, await load(`leaves/${n}.webp`, true, false)] as const)),
    loadRockShapes(ASSETS + 'rocks/rocks.glb').then((r) => (progress.tick(), r)),
    load('plants/fern.webp', true, false),
  ]);

  const scene = new THREE.Scene();
  const sky = makeSkyUniforms();
  const lighting = new SkyLighting(sky, quality.shadowSize);
  scene.add(makeSkyDome(sky));
  scene.add(lighting.key, lighting.key.target, lighting.hemi);
  scene.fogNode = fog(lighting.fogColor(), densityFogFactor(lighting.fogDensity));

  const land = makeLandTexture();
  scene.add(makeGround(quality.terrainStep, land, { grass, dirt, dirtNormal }, quality.grassSize / 2));
  scene.add(makeWater(land, sky, lighting));
  const grassField = makeGrass(quality.grassSide, quality.grassSize, land, sky);
  scene.add(grassField.mesh);
  const lod = new URLSearchParams(location.search).get('lod');
  const allTrees = treeSpots();
  const barkTextures = Object.fromEntries(barks);
  const trees = makeTrees(allTrees, { bark: barkTextures, leaves: Object.fromEntries(leafList) }, sky, lighting.ambient, renderer, {
    farShare: quality.farTrees,
    detail: quality.treeDetail,
    nearTriangles: quality.nearTriangles,
    middle: quality.treeMiddle,
    middleTriangles: quality.middleTriangles,
    middleShadows: quality.middleShadows,
    pictureSize: quality.pictureSize,
    // For checks: ?lod=near draws every tree in full, ?lod=middle every tree simple, ?lod=far every tree as a picture.
    force: lod === 'near' || lod === 'middle' || lod === 'far' ? lod : undefined,
  });
  scene.add(trees.group);
  const rocks = rockSpots();
  // People stand on the ground as it's drawn, so their feet don't sink in.
  const ground = drawnGround(quality.terrainStep);
  const rockMeshes = makeRocks(rocks, rockShapes, quality.rockRange, quality.rockDetail, ground);
  scene.add(rockMeshes.group);
  const logs = logSpots();
  scene.add(makeLogs(logs, barkTextures.oak, ground));
  // Sticks and pebbles, drawn near you only.
  const sticks = stickSpots();
  const pebbles = pebbleSpots();
  const litter = makeLitter(sticks, pebbles, barkTextures.oak, quality.litterRange, ground);
  scene.add(litter.group);
  const solids = solidsFrom(trees.shown, rocks, logs);
  // Ferns on the forest floor (laid out from all the trees, so they're the same on every setting).
  const fernList = fernSpots(allTrees, logs);
  const ferns = makeFerns(fernList, frond, sky, quality.fernRange, ground);
  scene.add(ferns.group);
  // What can be looked at (inspected): src/sim/things.ts.
  const things = thingsFrom(trees.shown, rocks, ground, fernList, logs, sticks, pebbles);
  const raycaster = new THREE.Raycaster();

  // You, other people, and the person on the creation screen.
  const input = makePlayInput();
  const player = new Player(0, 20, 0);
  scene.add(player.root);
  const shadows = quality.shadowSize > 0;
  const clockOffset = { ms: 0 };
  player.ground = ground;
  const others = new Others(shadows && quality.people.shadows, quality.people.bodies, () => Date.now() + clockOffset.ms, ground);
  scene.add(others.group);
  // Names over people's heads: a layer above the world, below the buttons.
  const nameLayer = document.createElement('div');
  nameLayer.className = 'names';
  host.appendChild(nameLayer);
  others.setNameLayer(nameLayer);
  let you: Person | null = null;
  let preview: Person | null = null;
  let previewTurn = 0;
  let previewLook: Look | null = null;
  let previewBusy = false;
  let mode: Mode = 'home';
  // Bumped whenever the screen changes, so slow loads don't switch back to a screen already left.
  let generation = 0;
  // Where people are shown while being made: the meadow south of the pond, the big tree behind.
  const STAGE = { x: -2.5, z: 15.5 };

  // Views for checking the look (?lineup=, ?look=pond): src/world/checks.ts.
  const checks = await makeCheckViews(scene, shadows, ground);
  // Load the people data with the world, so the first person appears without a wait.
  void loadPeople();

  const camera = makeHomeCamera();
  const startMs = performance.now();
  const place = () => {
    const seconds = (performance.now() - startMs) / 1000 + 37;
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    if (mode === 'play') player.placeCamera(camera, w / h);
    else if (mode === 'create') stageCamera(camera, w / h, STAGE, preview?.height ?? 1.7);
    else if (!checks.placeCamera(camera, w / h)) driftCamera(camera, seconds, w / h);
    grassField.follow(camera.position.x, camera.position.z);
    sky.pixelAngle.value = (camera.fov * Math.PI) / 180 / Math.max(1, h * pixelRatio);
  };
  let skyTimer = -1;
  const eyeAt = new THREE.Vector3(1e9, 0, 0);
  const updateSky = () => {
    const now = clock();
    lighting.update(skyAt(now), now);
    renderer.toneMappingExposure = lighting.exposure;
  };
  updateSky();
  place();
  progress.step(0.9);

  // Build every shader before the first frame, so it doesn't stutter as it starts.
  await renderer.compileAsync(scene, camera);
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

  // For testing on a device: ?fps=1 shows frames a second, sharpness, draws and triangles in a corner.
  const meter = new URLSearchParams(location.search).get('fps') ? document.createElement('div') : null;
  let meterFrames = 0;
  let meterStart = performance.now();
  if (meter) {
    meter.className = 'meter';
    host.appendChild(meter);
    // For the budget check (tools/budget.mjs): what's in the scene, and what the last frame drew.
    (window as unknown as { __nlScene: THREE.Scene }).__nlScene = scene;
    (window as unknown as { __nlDrawn: () => { draws: number; triangles: number } }).__nlDrawn = () => ({
      draws: renderer.info.render.drawCalls,
      triangles: renderer.info.render.triangles,
    });
  }
  const showMeter = (now: number) => {
    if (!meter) return;
    meterFrames++;
    if (now - meterStart < 1000) return;
    const fps = Math.round((meterFrames * 1000) / (now - meterStart));
    const r = renderer.info.render;
    meter.textContent = `${fps} fps · ${pixelRatio.toFixed(2)}x · ${r.drawCalls} draws · ${Math.round(r.triangles / 1000)}k tris`;
    meterFrames = 0;
    meterStart = now;
  };

  let drawn = 0;
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (mode === 'play') {
      player.update(input, dt, solids);
      others.update(dt, player.position);
    }
    if (mode === 'create' && preview) {
      preview.root.rotation.y = Math.PI * 0.82 + previewTurn;
      preview.update(dt, 0);
    }
    checks.update(dt);
    if (now - skyTimer > 1000) {
      skyTimer = now;
      updateSky();
    }
    place();
    // Eyes adjust under the trees; at once if the camera jumped (starting, or a new view).
    const jumped = eyeAt.distanceToSquared(camera.position) > 64;
    eyeAt.copy(camera.position);
    lighting.adapt(forestAt(camera.position.x, camera.position.z), jumped ? Infinity : dt);
    renderer.toneMappingExposure = lighting.exposure;
    trees.update(camera.position);
    rockMeshes.update(camera.position);
    litter.update(camera.position);
    ferns.update(camera.position);
    if (mode === 'play') others.placeNames(camera, host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight, player.position);
    renderer.render(scene, camera);
    adapt(now);
    showMeter(now);
    drawn++;
    if (drawn === 3) opts.onReady?.();
  });

  const reshapePreview = async () => {
    if (previewBusy || !preview || !previewLook) return;
    previewBusy = true;
    try {
      // Keep going until the look stops changing (sliders can move faster than people are made).
      let look: Look | null = null;
      while (look !== previewLook) {
        look = previewLook;
        await preview.setLook(look);
      }
    } finally {
      previewBusy = false;
    }
  };

  return {
    canvas,
    backend,
    input,
    others,
    async showCreate(look) {
      const mine = ++generation;
      previewLook = look;
      if (!preview) {
        const made = await Person.create(look, { shadows });
        if (preview) made.dispose();
        else {
          preview = made;
          preview.root.position.set(STAGE.x, ground(STAGE.x, STAGE.z), STAGE.z);
          scene.add(preview.root);
        }
        if (previewLook !== look) void reshapePreview();
      } else void reshapePreview();
      if (mine !== generation || !preview) return;
      previewTurn = 0;
      preview.root.visible = true;
      mode = 'create';
    },
    updateCreate(look) {
      previewLook = look;
      void reshapePreview();
    },
    turnPreview(by) {
      previewTurn += by;
    },
    async enterPlay(state, now) {
      const mine = ++generation;
      clockOffset.ms = now - Date.now();
      const years = ageNow(state.look, state.born, now);
      if (!you) you = await Person.create(state.look, { shadows }, years);
      else await you.setLook(state.look, years);
      if (mine !== generation) return;
      if (preview) preview.root.visible = false;
      player.setPerson(you);
      player.moveTo(state.x, state.z, state.yaw);
      // Start behind your person, looking the way they face.
      player.yaw = state.yaw;
      mode = 'play';
      Object.assign(input, makePlayInput());
      player.setView(player.view);
      player.update(input, 0, solids);
    },
    leavePlay() {
      generation++;
      mode = 'home';
      if (preview) preview.root.visible = false;
      Object.assign(input, makePlayInput());
      player.setPerson(null);
      others.clear();
    },
    toggleView() {
      player.setView(player.view === 'first' ? 'third' : 'first');
      player.update(input, 0, solids);
      return player.view;
    },
    view: () => player.view,
    you: () => ({ ...player.position, yaw: player.facingYaw, gait: player.gait }),
    correct(x, z) {
      player.moveTo(x, z);
    },
    setCanRun(can) {
      player.canRun = can;
    },
    where: () => ({ mode, view: player.view, ...player.position, yaw: player.yaw }),
    inspect(x, y) {
      const w = host.clientWidth || window.innerWidth;
      const h = host.clientHeight || window.innerHeight;
      camera.updateMatrixWorld();
      raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), camera);
      const { origin: o, direction: d } = raycaster.ray;
      return inspectAlong({ x: o.x, y: o.y, z: o.z, dx: d.x, dy: d.y, dz: d.z }, player.eyes, things, ground)?.kind ?? null;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      canvas.remove();
      nameLayer.remove();
      meter?.remove();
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
