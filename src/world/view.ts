// The world: sets up three.js, loads what the world needs, and draws it every frame with the sky
// following the world clock. On the home screen the camera drifts round the clearing; in the
// playable test it follows your person (src/world/player.ts).
import * as THREE from 'three/webgpu';
import { T } from './tsl';

const {densityFogFactor, fog } = T;
import { skyAt } from '../sim/sky';
import { driftCamera, makeHomeCamera } from './camera';
import { makeGrass } from './grass';
import { rockSpots, solidsFrom, treeSpots } from '../sim/layout';
import { Player, makePlayInput, type PlayInput, type View } from './player';
import type { Quality } from './quality';
import { loadRockShapes, makeRocks } from './rocks';
import { SkyLighting, makeSkyDome, makeSkyUniforms } from './sky';
import { makeGround, makeLandTexture } from './terrain';
import { makeTrees } from './trees';
import { makeWater } from './water';
import { Person } from './people/person';
import { loadPeople } from './people/assets';
import { Others } from './others';
import { ageNow, defaultLook, type Look } from '../sim/people';
import { WATER_LEVEL, heightAt } from '../sim/land';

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
  progress.expect(4 + barkNames.length * 3 + leafNames.length);
  const loadBark = async (name: string) => {
    const [color, normal, orm] = await Promise.all([load(`bark/${name}_color.jpg`, true), load(`bark/${name}_normal.jpg`, false), load(`bark/${name}_orm.jpg`, false)]);
    return [name, { color, normal, orm }] as const;
  };
  const [grass, dirt, dirtNormal, barks, leafList, rockShapes] = await Promise.all([
    load('ground/grass_color.jpg', true),
    load('ground/dirt_color.jpg', true),
    load('ground/dirt_normal.jpg', false),
    Promise.all(barkNames.map(loadBark)),
    Promise.all(leafNames.map(async (n) => [n, await load(`leaves/${n}.webp`, true, false)] as const)),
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
  const trees = makeTrees(treeSpots(), quality.farTrees, { bark: Object.fromEntries(barks), leaves: Object.fromEntries(leafList) }, sky);
  scene.add(trees.group);
  const rocks = rockSpots();
  scene.add(makeRocks(rocks, rockShapes));
  const solids = solidsFrom(trees.shown, rocks);

  // You, other people, and the person on the creation screen.
  const input = makePlayInput();
  const player = new Player(0, 20, 0);
  scene.add(player.root);
  const shadows = quality.shadowSize > 0;
  const clockOffset = { ms: 0 };
  const others = new Others(shadows && quality.people.shadows, quality.people.bodies, () => Date.now() + clockOffset.ms);
  scene.add(others.group);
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

  // For checking people: ?lineup=1 stands a row of different people in front of the camera (move: two walk).
  const lineup: { person: Person; speed: number }[] = [];
  const lineupMode = new URLSearchParams(location.search).get('lineup');
  const lookAtPond = new URLSearchParams(location.search).get('look') === 'pond';
  if (lineupMode) {
    const looks: [Look, number][] = [
      [{ ...defaultLook('female'), age: 24, hair: 'long', hairColour: 'brown', skin: 'skin-2' }, 0],
      [{ ...defaultLook('male'), age: 30, hair: 'short', hairColour: 'black', skin: 'skin-6' }, 0],
      [{ ...defaultLook('female'), age: 15, height: 158, weight: 46, hair: 'ponytail', hairColour: 'blonde', skin: 'skin-4' }, lineupMode === 'move' ? 1.4 : 0],
      [{ ...defaultLook('male'), age: 70, height: 172, weight: 85, hair: 'short', hairColour: 'grey', skin: 'skin-1' }, lineupMode === 'move' ? 3.6 : 0],
      [{ ...defaultLook('female'), age: 45, height: 170, weight: 88, hair: 'ponytail', hairColour: 'black', skin: 'skin-8' }, 0],
    ];
    const made = await Promise.all(looks.map(([look]) => Person.create(look, { shadows })));
    made.forEach((person, i) => {
      const x = -7 + i * 1.1 - 2.2;
      const z = 17 - 3.5;
      person.root.position.set(x, heightAt(x, z), z);
      person.root.rotation.y = Math.PI + (looks[i][1] > 0 ? -Math.PI / 2 : 0);
      scene.add(person.root);
      if (lineupMode === 'far') person.setFar(true);
      lineup.push({ person, speed: looks[i][1] });
    });
  }
  // Load the people data with the world, so the first person appears without a wait.
  void loadPeople();

  const camera = makeHomeCamera();
  const startMs = performance.now();
  const place = () => {
    const seconds = (performance.now() - startMs) / 1000 + 37;
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    if (mode === 'play') player.placeCamera(camera, w / h);
    else if (mode === 'create') stageCamera(camera, w / h, preview?.height ?? 1.7);
    else if (lookAtPond) {
      // ?look=pond: standing at the water's edge, for checking the pond.
      camera.fov = 55;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.set(-3.5, heightAt(-3.5, 9.8) + 1.65, 9.8);
      camera.lookAt(1.5, WATER_LEVEL + 0.4, -2);
    }
    else if (lineup.length && lineupMode === 'faces') {
      // ?lineup=faces: close to the first three faces.
      camera.fov = 30;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.set(-8.1, heightAt(-8.1, 13.5) + 1.62, 15.4);
      camera.lookAt(-8.1, heightAt(-8.1, 13.5) + 1.5, 13.5);
    } else if (lineup.length) {
      camera.fov = 40;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      camera.position.set(-7.2, heightAt(-7, 17) + 1.25, 17 + 1.2);
      camera.lookAt(-7.2, heightAt(-7, 13.5) + 0.95, 13.5);
    } else driftCamera(camera, seconds, w / h);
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
    for (const l of lineup) l.person.update(dt, l.speed);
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

  /** The camera on the creation screen: in front of the person, the pond and the big tree behind.
   *  Wide screens: the person stands left of the choices. Tall screens: in the top half, above them. */
  function stageCamera(cam: THREE.PerspectiveCamera, aspect: number, height: number) {
    const tall = aspect < 1;
    const ground = heightAt(STAGE.x, STAGE.z);
    const middle = ground + height * 0.5;
    if (tall) {
      cam.fov = 40;
      const away = 5.8;
      // Aim below the person so they sit in the top half of the screen.
      const below = Math.tan(THREE.MathUtils.degToRad(0.24 * cam.fov)) * away;
      cam.position.set(STAGE.x, ground + height * 0.56, STAGE.z + away);
      cam.lookAt(STAGE.x, middle - below, STAGE.z);
    } else {
      cam.fov = 32;
      cam.position.set(STAGE.x - 0.85, ground + height * 0.62, STAGE.z + 4.2);
      cam.lookAt(STAGE.x + 0.42, ground + height * 0.52, STAGE.z);
    }
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }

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
          preview.root.position.set(STAGE.x, heightAt(STAGE.x, STAGE.z), STAGE.z);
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
