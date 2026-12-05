import { describe, expect, it } from 'vitest';
import { advanceNeeds, canRun, freshNeeds, secondsUntilDeath } from '../src/sim/needs';

const HOUR = 3600;

describe('needs', () => {
  it('start full', () => {
    expect(freshNeeds()).toEqual({ health: 100, hunger: 100, thirst: 100, energy: 100 });
  });

  it('drop in real time, faster when moving', () => {
    const idle = advanceNeeds(freshNeeds(), 'idle', 10 * HOUR).needs;
    const walk = advanceNeeds(freshNeeds(), 'walk', 10 * HOUR).needs;
    const run = advanceNeeds(freshNeeds(), 'run', 2 * HOUR).needs;
    expect(idle.thirst).toBeCloseTo(100 - 16.7, 5);
    expect(walk.thirst).toBeLessThan(idle.thirst);
    expect(run.energy).toBeCloseTo(100 - 36, 5);
    expect(idle.health).toBe(100);
  });

  it('give the same answer in one go or in steps', () => {
    let stepped = freshNeeds();
    for (let i = 0; i < 50; i++) stepped = advanceNeeds(stepped, 'idle', HOUR).needs;
    const once = advanceNeeds(freshNeeds(), 'idle', 50 * HOUR);
    expect(once.diedAfter).toBeUndefined();
    for (const k of Object.keys(once.needs)) expect(stepped[k]).toBeCloseTo(once.needs[k], 6);
  });

  it('stop running when energy is empty', () => {
    const tired = advanceNeeds(freshNeeds(), 'idle', 20 * HOUR).needs;
    expect(tired.energy).toBe(0);
    expect(canRun(tired)).toBe(false);
    expect(canRun(freshNeeds())).toBe(true);
    // Asking to run after that only costs as much as walking.
    const ran = advanceNeeds(tired, 'run', HOUR).needs;
    const walked = advanceNeeds(tired, 'walk', HOUR).needs;
    expect(ran).toEqual(walked);
  });

  it('kill a person left standing in under three days, of thirst', () => {
    const death = secondsUntilDeath(freshNeeds(), 'idle');
    expect(death.cause).toBe('thirst');
    expect(death.seconds / HOUR).toBeGreaterThan(60);
    expect(death.seconds / HOUR).toBeLessThan(72);
    const out = advanceNeeds(freshNeeds(), 'idle', death.seconds + 1);
    expect(out.needs.health).toBe(0);
    expect(out.diedAfter).toBeCloseTo(death.seconds, 3);
  });
});
