// Views for checking the look, from the address (docs/working.md). They change nothing for players.
//   ?lineup=1      a row of different people in front of the camera
//   ?lineup=move   two of them walking and running on the spot
//   ?lineup=far    the simpler bodies used for people far away
//   ?lineup=faces  a close look at faces
//   ?lineup=walk   seen side on: one walking and one running back and forth across the meadow
//                  (&follow=walk or &follow=run keeps the camera beside one of them, &near=1 closer,
//                  &front=1 from in front)
//   ?look=pond     standing at the pond's edge
//   ?look=forest   standing in the forest, looking further in
//   ?look=edge     standing in the meadow, looking at the forest's edge
//   ?look=floor    in the forest, looking at a fallen log on the forest floor
//   ?look=at&from=x,z&to=x,z   standing anywhere (eye height), looking towards a spot
//   &nograss=1     hides the grass, to see feet
//   &film=1        people only move when window.__nlFilm(seconds) is called (for frame-by-frame checks)
import * as THREE from 'three/webgpu';
import { WATER_LEVEL, heightAt } from '../sim/land';
import { logSpots, treeSpots } from '../sim/layout';
import { defaultLook, type Look } from '../sim/people';
import { Person } from './people/person';

export interface CheckViews {
  /** Points the camera for a check view. False when there's no check view (the normal camera then). */
  placeCamera(cam: THREE.PerspectiveCamera, aspect: number): boolean;
  update(dt: number): void;
}

const ROW_Z = 13.5;
const WALK_SPEED = 1.4;
const RUN_SPEED = 3.6;

export async function makeCheckViews(scene: THREE.Scene, shadows: boolean, ground: (x: number, z: number) => number = heightAt, search = location.search): Promise<CheckViews> {
  const params = new URLSearchParams(search);
  const lineupMode = params.get('lineup');
  const look = params.get('look');
  const pond = look === 'pond';
  const follow = params.get('follow');
  const near = params.get('near') ? 1.9 : 4.2;
  const front = !!params.get('front');
  const grass = scene.getObjectByName('grass');
  if (grass && params.get('nograss')) grass.visible = false;
  // Frame by frame: time only moves on when asked.
  let film = params.get('film') ? 0 : -1;
  if (film >= 0) (window as unknown as { __nlFilm: (s: number) => void }).__nlFilm = (seconds) => (film += seconds);
  const row: { person: Person; speed: number }[] = [];
  const walkers: { person: Person; speed: number; x: number; z: number; way: number }[] = [];

  if (lineupMode === 'walk') {
    const looks: [Look, number, number][] = [
      [{ ...defaultLook('female'), age: 24, hair: 'long', hairColour: 'brown', skin: 'skin-2' }, WALK_SPEED, ROW_Z],
      [{ ...defaultLook('male'), age: 30, hair: 'short', hairColour: 'black', skin: 'skin-6' }, RUN_SPEED, ROW_Z - 2.5],
    ];
    const made = await Promise.all(looks.map(([look]) => Person.create(look, { shadows })));
    made.forEach((person, i) => {
      scene.add(person.root);
      walkers.push({ person, speed: looks[i][1], x: -7.2 - 3 + i * 2, z: looks[i][2], way: 1 });
    });
  } else if (lineupMode) {
    const moving = lineupMode === 'move';
    const looks: [Look, number][] = [
      [{ ...defaultLook('female'), age: 24, hair: 'long', hairColour: 'brown', skin: 'skin-2' }, 0],
      [{ ...defaultLook('male'), age: 30, hair: 'short', hairColour: 'black', skin: 'skin-6' }, 0],
      [{ ...defaultLook('female'), age: 19, height: 158, weight: 50, hair: 'ponytail', hairColour: 'blonde', skin: 'skin-4' }, moving ? 1.4 : 0],
      [{ ...defaultLook('male'), age: 70, height: 172, weight: 85, hair: 'short', hairColour: 'grey', skin: 'skin-1' }, moving ? 3.6 : 0],
      [{ ...defaultLook('female'), age: 45, height: 170, weight: 88, hair: 'ponytail', hairColour: 'black', skin: 'skin-8' }, 0],
    ];
    const made = await Promise.all(looks.map(([look]) => Person.create(look, { shadows })));
    made.forEach((person, i) => {
      const x = -9.2 + i * 1.1;
      person.root.position.set(x, ground(x, ROW_Z), ROW_Z);
      // Facing the camera, or side on while moving.
      person.root.rotation.y = Math.PI + (looks[i][1] > 0 ? -Math.PI / 2 : 0);
      if (lineupMode === 'far') person.setFar(true);
      scene.add(person.root);
      row.push({ person, speed: looks[i][1] });
    });
  }

  const spot = look === 'at' ? [...(params.get('from') ?? '0,0').split(','), ...(params.get('to') ?? '0,-10').split(',')].map(Number) : null;
  const log = look === 'floor' ? logSpots().reduce((a, b) => (Math.hypot(a.x + 41, a.z - 6) < Math.hypot(b.x + 41, b.z - 6) ? a : b)) : null;
  const aim = (cam: THREE.PerspectiveCamera, aspect: number, fov: number, from: THREE.Vector3Tuple, to: THREE.Vector3Tuple) => {
    cam.fov = fov;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.position.set(...from);
    cam.lookAt(...to);
  };

  return {
    placeCamera(cam, aspect) {
      if (pond) aim(cam, aspect, 55, [-3.5, heightAt(-3.5, 9.8) + 1.65, 9.8], [1.5, WATER_LEVEL + 0.4, -2]);
      else if (look === 'forest') aim(cam, aspect, 60, [-41, ground(-41, 6) + 1.65, 6], [-60, ground(-60, 2) + 3, 2]);
      else if (look === 'edge') aim(cam, aspect, 60, [-18, ground(-18, 8) + 1.65, 8], [-40, ground(-40, 4) + 4, 4]);
      else if (look === 'floor' && log) {
        // Side on to the log nearest the forest view, a few metres back, where no trunk is in the way.
        const clear = (x: number, z: number) => !treeSpots().some((t) => Math.hypot(t.x - x, t.z - z) < 1.6);
        let x = log.x - Math.sin(log.turn) * 5.5;
        let z = log.z + Math.cos(log.turn) * 5.5;
        for (const away of [5.5, -5.5, 7, -7, 4.5, -4.5]) {
          const tx = log.x - Math.sin(log.turn) * away;
          const tz = log.z + Math.cos(log.turn) * away;
          if (clear(tx, tz)) {
            x = tx;
            z = tz;
            break;
          }
        }
        aim(cam, aspect, 60, [x, ground(x, z) + 1.65, z], [log.x, ground(log.x, log.z) + 0.5, log.z]);
      } else if (look === 'at' && spot) {
        const [fx, fz, tx, tz] = spot;
        aim(cam, aspect, 60, [fx, ground(fx, fz) + 1.65, fz], [tx, ground(tx, tz) + 1.5, tz]);
      }
      else if (walkers.length && follow) {
        const w = walkers[follow === 'run' ? 1 : 0];
        const g = ground(w.x, w.z);
        const y = near < 3 ? 0.95 : 0.8;
        if (front) aim(cam, aspect, 36, [w.x + w.way * near, g + y + 0.1, w.z + 0.4], [w.x, g + y, w.z]);
        else aim(cam, aspect, 36, [w.x, g + y + 0.05, w.z + near], [w.x, g + y, w.z]);
      } else if (walkers.length) aim(cam, aspect, 38, [-7.2, heightAt(-7.2, ROW_Z + 7) + 1.0, ROW_Z + 7], [-7.2, heightAt(-7.2, ROW_Z) + 0.8, ROW_Z - 1]);
      else if (row.length && lineupMode === 'faces') {
        const g = heightAt(-8.1, ROW_Z);
        aim(cam, aspect, 30, [-8.1, g + 1.62, ROW_Z + 1.9], [-8.1, g + 1.5, ROW_Z]);
      } else if (row.length) aim(cam, aspect, 40, [-7.2, heightAt(-7, 17) + 1.25, 18.2], [-7.2, heightAt(-7, ROW_Z) + 0.95, ROW_Z]);
      else return false;
      return true;
    },
    update(frame) {
      let dt = frame;
      if (film >= 0) {
        dt = film;
        film = 0;
      }
      for (const r of row) r.person.update(dt, r.speed);
      // Back and forth along a line 6 m long, turning at the ends.
      for (const w of walkers) {
        w.x += w.way * w.speed * dt;
        if (Math.abs(w.x + 7.2) > 3) w.way = w.x + 7.2 > 0 ? -1 : 1;
        w.person.root.position.set(w.x, ground(w.x, w.z), w.z);
        // Facing the way they go: 0 is north (-z), so east (+x) is -90 degrees.
        w.person.root.rotation.y = w.way > 0 ? -Math.PI / 2 : Math.PI / 2;
        w.person.update(dt, w.speed, ground);
      }
    },
  };
}
