// A stand-in body for third person: plain, human-sized and human-shaped, swinging its arms and legs
// as it walks. Only a placeholder until the real, realistic character is made.
import * as THREE from 'three/webgpu';

export interface StandInBody {
  group: THREE.Group;
  /** speed in metres a second, dt in seconds. */
  animate(speed: number, dt: number): void;
}

const HEIGHT = 1.75;

function limb(radius: number, length: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CapsuleGeometry(radius, length - radius * 2, 6, 12);
  geo.translate(0, -length / 2, 0); // hangs down from its joint
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export function makeStandInBody(): StandInBody {
  const mat = new THREE.MeshStandardNodeMaterial({ color: 0xb4aea3, roughness: 0.85, metalness: 0 });
  const group = new THREE.Group();
  group.name = 'stand-in body';

  const hipY = HEIGHT * 0.52;
  const shoulderY = HEIGHT * 0.81;

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, shoulderY - hipY - 0.1, 6, 14), mat);
  torso.position.y = (hipY + shoulderY) / 2;
  torso.scale.z = 0.7;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), mat);
  head.position.y = HEIGHT - 0.12;
  head.scale.set(0.9, 1.08, 1);
  head.castShadow = true;
  group.add(head);

  const joint = (x: number, y: number, child: THREE.Mesh) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(child);
    group.add(pivot);
    return pivot;
  };
  const legL = joint(-0.1, hipY, limb(0.07, hipY, mat));
  const legR = joint(0.1, hipY, limb(0.07, hipY, mat));
  const armL = joint(-0.22, shoulderY - 0.03, limb(0.05, 0.68, mat));
  const armR = joint(0.22, shoulderY - 0.03, limb(0.05, 0.68, mat));

  let phase = 0;
  let swing = 0;
  return {
    group,
    animate(speed, dt) {
      // Stride length grows with speed, so steps match the ground covered.
      const stride = 0.75 + speed * 0.12;
      phase += (speed / stride) * Math.PI * dt;
      const target = Math.min(1, speed / 1.4) * (speed > 2.5 ? 0.75 : 0.5);
      swing += (target - swing) * Math.min(1, dt * 8);
      const s = Math.sin(phase) * swing;
      legL.rotation.x = s;
      legR.rotation.x = -s;
      armL.rotation.x = -s * 0.8;
      armR.rotation.x = s * 0.8;
      group.position.y = Math.abs(Math.cos(phase)) * 0.025 * Math.min(1, speed);
    },
  };
}
