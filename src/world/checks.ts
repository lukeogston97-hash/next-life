// Views for checking the look, from the address (docs/working.md). They change nothing for players.
//   ?lineup=1      a row of different people in front of the camera
//   ?lineup=move   two of them walking and running on the spot
//   ?lineup=far    the simpler bodies used for people far away
//   ?lineup=faces  a close look at faces
//   ?look=pond     standing at the pond's edge
import * as THREE from 'three/webgpu';
import { WATER_LEVEL, heightAt } from '../sim/land';
import { defaultLook, type Look } from '../sim/people';
import { Person } from './people/person';

export interface CheckViews {
  /** Points the camera for a check view. False when there's no check view (the normal camera then). */
  placeCamera(cam: THREE.PerspectiveCamera, aspect: number): boolean;
  update(dt: number): void;
}

const ROW_Z = 13.5;

export async function makeCheckViews(scene: THREE.Scene, shadows: boolean, search = location.search): Promise<CheckViews> {
  const params = new URLSearchParams(search);
  const lineupMode = params.get('lineup');
  const pond = params.get('look') === 'pond';
  const row: { person: Person; speed: number }[] = [];

  if (lineupMode) {
    const moving = lineupMode === 'move';
    const looks: [Look, number][] = [
      [{ ...defaultLook('female'), age: 24, hair: 'long', hairColour: 'brown', skin: 'skin-2' }, 0],
      [{ ...defaultLook('male'), age: 30, hair: 'short', hairColour: 'black', skin: 'skin-6' }, 0],
      [{ ...defaultLook('female'), age: 15, height: 158, weight: 46, hair: 'ponytail', hairColour: 'blonde', skin: 'skin-4' }, moving ? 1.4 : 0],
      [{ ...defaultLook('male'), age: 70, height: 172, weight: 85, hair: 'short', hairColour: 'grey', skin: 'skin-1' }, moving ? 3.6 : 0],
      [{ ...defaultLook('female'), age: 45, height: 170, weight: 88, hair: 'ponytail', hairColour: 'black', skin: 'skin-8' }, 0],
    ];
    const made = await Promise.all(looks.map(([look]) => Person.create(look, { shadows })));
    made.forEach((person, i) => {
      const x = -9.2 + i * 1.1;
      person.root.position.set(x, heightAt(x, ROW_Z), ROW_Z);
      // Facing the camera, or side on while moving.
      person.root.rotation.y = Math.PI + (looks[i][1] > 0 ? -Math.PI / 2 : 0);
      if (lineupMode === 'far') person.setFar(true);
      scene.add(person.root);
      row.push({ person, speed: looks[i][1] });
    });
  }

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
      else if (row.length && lineupMode === 'faces') {
        const g = heightAt(-8.1, ROW_Z);
        aim(cam, aspect, 30, [-8.1, g + 1.62, ROW_Z + 1.9], [-8.1, g + 1.5, ROW_Z]);
      } else if (row.length) aim(cam, aspect, 40, [-7.2, heightAt(-7, 17) + 1.25, 18.2], [-7.2, heightAt(-7, ROW_Z) + 0.95, ROW_Z]);
      else return false;
      return true;
    },
    update(dt) {
      for (const r of row) r.person.update(dt, r.speed);
    },
  };
}
