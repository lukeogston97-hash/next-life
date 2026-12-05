// A person's skeleton: MakeHuman's game rig with every bone placed at its joint for this body, standing
// straight with no turns, plus the few measurements the movement needs (src/world/people/motion.ts).
// Used by people in the world (person.ts) and by the checks in tests/motion.test.ts.
import * as THREE from 'three/webgpu';
import type { Look } from '../../sim/people';
import type { PeopleData } from './assets';
import type { MotionRig } from './motion';
import { middle, type Shape } from './shape';

export interface Bones {
  list: THREE.Bone[];
  byName: Map<string, THREE.Bone>;
  /** Bones without a parent bone (they hang from the model). */
  roots: THREE.Bone[];
}

/** Makes the rig's bones, joined up, with nothing placed yet. */
export function makeBones(data: PeopleData): Bones {
  const list = data.bones.map((def) => {
    const bone = new THREE.Bone();
    bone.name = def.name;
    return bone;
  });
  const roots: THREE.Bone[] = [];
  data.bones.forEach((def, i) => {
    if (def.parent >= 0) list[def.parent].add(list[i]);
    else roots.push(list[i]);
  });
  return { list, byName: new Map(list.map((b) => [b.name, b])), roots };
}

/**
 * Places every bone at its joint for this body, standing straight (all turns undone), and works out the
 * measurements for movement. Returns each bone's joint in the model's space too (for binding the skin).
 */
export function fitBones(data: PeopleData, shape: Shape, look: Look, bones: Bones): { heads: THREE.Vector3[]; rig: MotionRig } {
  const p = shape.points;
  const v = { x: 0, y: 0, z: 0 };
  const heads = data.bones.map((b) => {
    middle(p, b.head, v);
    return new THREE.Vector3(v.x, v.y, v.z);
  });
  data.bones.forEach((def, i) => {
    const bone = bones.list[i];
    const parent = def.parent >= 0 ? heads[def.parent] : new THREE.Vector3();
    bone.position.subVectors(heads[i], parent);
    bone.quaternion.identity();
    bone.scale.set(1, 1, 1);
  });
  const at = (name: string) => heads[data.bones.findIndex((b) => b.name === name)];
  // How far each arm turns down from the model's arms-out pose to hang just clear of the body.
  const lower = (side: 'l' | 'r') => {
    const s = at(`upperarm_${side}`);
    const e = at(`lowerarm_${side}`);
    const out = Math.atan2(Math.abs(e.x - s.x), -(e.y - s.y));
    const clear = 0.1 + (0.12 * Math.max(0, look.weight / (look.height / 100) ** 2 - 24)) / 14;
    return (out - clear) * (side === 'l' ? -1 : 1);
  };
  // The model's forearms point well forward of the upper arms; how far, so the arms can hang straight.
  const bend = (side: 'l' | 'r') => {
    const s = at(`upperarm_${side}`);
    const e = at(`lowerarm_${side}`);
    const w = at(`hand_${side}`);
    const pitch = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.z - a.z, Math.hypot(b.x - a.x, b.y - a.y));
    return pitch(e, w) - pitch(s, e);
  };
  const pelvis = bones.byName.get('pelvis')!;
  return {
    heads,
    rig: {
      bones: bones.byName,
      lowerLeft: lower('l'),
      lowerRight: lower('r'),
      bendLeft: bend('l'),
      bendRight: bend('r'),
      height: shape.height,
      pelvisRest: pelvis.position.clone(),
    },
  };
}
