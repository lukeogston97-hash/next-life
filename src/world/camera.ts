// The home screen's camera: a slow circle above the clearing, looking down at an angle at the road and
// the big tree, so the world reads like a little model on a table (the bright, stylised look, Luke,
// 8 Dec 2026). And the creation screen's camera, on the person being made.
import * as THREE from 'three/webgpu';
import { heightAt } from '../sim/land';

const LAP_SECONDS = 540;

export function makeHomeCamera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1500);
  cam.name = 'home camera';
  return cam;
}

/** Points the camera for a moment in time (seconds). Higher and further back on a tall screen. */
export function driftCamera(cam: THREE.PerspectiveCamera, seconds: number, aspect: number): void {
  const tall = aspect < 1;
  cam.fov = tall ? 60 : 38;
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  const a = (seconds / LAP_SECONDS) * Math.PI * 2 + 2.1;
  // Inside the clearing's ring, where nothing tall grows (src/sim/layout.ts, CAMERA_RING), so no tree
  // ever comes between the camera and the clearing.
  const radius = 26 + Math.sin(seconds * 0.021) * 1.2;
  const height = (tall ? 18 : 12.5) + Math.sin(seconds * 0.05) * 0.5;
  const x = Math.cos(a) * radius;
  const z = Math.sin(a) * radius;
  cam.position.set(x, heightAt(x, z) + height, z);
  // Aim a little past the middle of the clearing. On a wide screen, a little left of it too, so the road
  // and the big tree sit right of the name and buttons (bottom left); on a tall one, straight at it.
  const past = tall ? 4 : 9;
  const side = tall ? 0 : 6;
  const tx = -Math.cos(a) * past - Math.sin(a) * side;
  const tz = -Math.sin(a) * past + Math.cos(a) * side;
  cam.lookAt(tx, heightAt(tx, tz) + (tall ? -1 : 2.2), tz);
}

/** The camera on the creation screen: in front of the person, the pond and the big tree behind.
 *  Wide screens: the person stands left of the choices. Tall screens: in the top half, above them. */
export function stageCamera(cam: THREE.PerspectiveCamera, aspect: number, stage: { x: number; z: number }, height: number): void {
  const tall = aspect < 1;
  const ground = heightAt(stage.x, stage.z);
  const middle = ground + height * 0.5;
  if (tall) {
    cam.fov = 40;
    const away = 5.8;
    // Aim below the person so they sit in the top half of the screen.
    const below = Math.tan(THREE.MathUtils.degToRad(0.24 * cam.fov)) * away;
    cam.position.set(stage.x, ground + height * 0.56, stage.z + away);
    cam.lookAt(stage.x, middle - below, stage.z);
  } else {
    cam.fov = 32;
    cam.position.set(stage.x - 0.85, ground + height * 0.62, stage.z + 4.2);
    cam.lookAt(stage.x + 0.42, ground + height * 0.52, stage.z);
  }
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
}
