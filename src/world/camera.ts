// The home screen's camera: a slow walk round the clearing, looking in at the big tree.
import * as THREE from 'three/webgpu';
import { heightAt } from '../sim/land';
import { CAMERA_RING } from '../sim/layout';

const LAP_SECONDS = 420;

export function makeHomeCamera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1500);
  cam.name = 'home camera';
  return cam;
}

/** Points the camera for a moment in time (seconds). Wider and further back on a tall screen. */
export function driftCamera(cam: THREE.PerspectiveCamera, seconds: number, aspect: number): void {
  const tall = aspect < 1;
  cam.fov = tall ? 66 : 48;
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  const mid = (CAMERA_RING.inner + CAMERA_RING.outer) / 2;
  const a = (seconds / LAP_SECONDS) * Math.PI * 2 + 2.1;
  const radius = (tall ? mid + 1 : mid - 1) + Math.sin(seconds * 0.021) * 1.6;
  const x = Math.cos(a) * radius;
  const z = Math.sin(a) * radius;
  const ground = Math.max(heightAt(x, z), heightAt(x * 0.97, z * 0.97));
  const eye = 1.7 + Math.sin(seconds * 0.05) * 0.25;
  cam.position.set(x, ground + eye, z);
  // Look a little ahead of the tree, so it sits off-centre as the camera walks round.
  const ahead = a + 0.32;
  const tx = Math.cos(ahead) * 4;
  const tz = Math.sin(ahead) * 4;
  cam.lookAt(tx, heightAt(tx, tz) + (tall ? 4.2 : 3.4), tz);
}
