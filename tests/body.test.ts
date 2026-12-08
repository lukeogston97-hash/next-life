// Checks the chunky people (src/world/people/person.ts): bodies the height chosen, about three heads tall,
// eyes where they should be, clothes that stay the same for a look, and a walk that keeps a foot on the
// ground (the hips drop as the legs spread). Runs the real code on real looks.
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { defaultLook, heightRange, weightRange, type Look } from '../src/sim/people';
import { Person, bodyPlan, clothesFor } from '../src/world/people/person';

const looks: Look[] = (['male', 'female'] as const).flatMap((sex) => {
  const base = defaultLook(sex);
  const [lo, hi] = heightRange(sex, 30);
  return [lo, hi].flatMap((height) => {
    const [wl, wh] = weightRange(height);
    return [wl, wh].map((weight) => ({ ...base, age: 30, height, weight }));
  });
});

function skinned(p: Person): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  p.root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh;
  });
  if (!found) throw new Error('no body');
  return found;
}

/** The lowest and highest points of the body as posed now. */
function extent(p: Person): { low: number; high: number } {
  const mesh = skinned(p);
  p.root.updateMatrixWorld(true);
  const pos = mesh.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < pos.count; i += 3) {
    mesh.getVertexPosition(i, v);
    low = Math.min(low, v.y);
    high = Math.max(high, v.y);
  }
  return { low, high };
}

describe('the chunky people', () => {
  it('are about three heads tall, with eyes high on a big head', () => {
    for (const look of looks) {
      const plan = bodyPlan(look);
      expect(plan.height).toBeCloseTo(look.height / 100, 5);
      const heads = plan.height / (plan.head.r * 2);
      expect(heads).toBeGreaterThan(2.4);
      expect(heads).toBeLessThan(3.2);
      expect(plan.eye / plan.height).toBeGreaterThan(0.75);
      expect(plan.eye / plan.height).toBeLessThan(0.9);
      expect(plan.hip).toBeLessThan(plan.shoulder);
    }
  });

  it('wear the same clothes for as long as their look stays the same', () => {
    const look = defaultLook('female');
    expect(clothesFor({ ...look, height: look.height + 5 })).toEqual(clothesFor(look));
  });

  it('stand on the ground, the height chosen', async () => {
    for (const look of looks) {
      const p = await Person.create(look, { shadows: false });
      const { low, high } = extent(p);
      expect(Math.abs(low), `${look.sex} ${look.height} cm feet`).toBeLessThan(0.03);
      // Hair can stand a little above the head.
      expect(high / (look.height / 100), `${look.sex} ${look.height} cm top`).toBeGreaterThan(0.98);
      expect(high / (look.height / 100), `${look.sex} ${look.height} cm top`).toBeLessThan(1.06);
      p.dispose();
    }
  });

  it('keep a foot on the ground while walking', async () => {
    const p = await Person.create(defaultLook('male'), { shadows: false });
    for (let i = 0; i < 90; i++) {
      p.update(1 / 30, 1.4);
      if (i < 30) continue;
      const { low } = extent(p);
      expect(low, `frame ${i}`).toBeGreaterThan(-0.03);
      expect(low, `frame ${i}`).toBeLessThan(0.03);
    }
    p.dispose();
  });
});
