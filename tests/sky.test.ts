import { describe, expect, it } from 'vitest';
import { makeClock, parseTestTime, worldClockTime } from '../src/sim/clock';
import { lightLevels, skyAt, toDirection } from '../src/sim/sky';

describe('world clock', () => {
  it('reads ?time as world clock time today', () => {
    const real = new Date('2026-12-05T10:00:00Z'); // 19:30 on the world clock
    const t = parseTestTime('?time=12:00', real)!;
    expect(t.toISOString()).toBe('2026-12-05T02:30:00.000Z');
    expect(worldClockTime(t)).toEqual({ hours: 12, minutes: 0 });
  });

  it('uses the world date, not the UTC date, near midnight', () => {
    const real = new Date('2026-12-05T15:00:00Z'); // 00:30 on 6 Dec on the world clock
    const t = parseTestTime('?time=6', real)!;
    expect(t.toISOString()).toBe('2026-12-05T20:30:00.000Z');
  });

  it('ignores times that make no sense', () => {
    const real = new Date();
    expect(parseTestTime('?time=25:00', real)).toBeNull();
    expect(parseTestTime('?time=abc', real)).toBeNull();
    expect(parseTestTime('', real)).toBeNull();
  });

  it('runs in real time without a test time', () => {
    const clock = makeClock('');
    expect(Math.abs(clock().getTime() - Date.now())).toBeLessThan(50);
  });
});

describe('sun and moon', () => {
  it('points north for azimuth 0 and east for 90', () => {
    const n = toDirection(0, 0);
    const e = toDirection(0, 90);
    expect(n[2]).toBeCloseTo(-1);
    expect(e[0]).toBeCloseTo(1);
  });

  it('has the sun high at midday and below the horizon at midnight', () => {
    const noon = skyAt(new Date('2026-12-05T03:00:00Z')); // 12:30 world clock
    const midnight = skyAt(new Date('2026-12-05T14:30:00Z')); // 00:00 world clock
    expect(noon.sunAltitude).toBeGreaterThan(60);
    expect(midnight.sunAltitude).toBeLessThan(-30);
    expect(lightLevels(noon).day).toBe(1);
    expect(lightLevels(midnight).night).toBe(1);
  });

  it('keeps directions unit length', () => {
    const s = skyAt(new Date('2026-12-05T09:30:00Z'));
    for (const v of [s.sunDir, s.moonDir]) expect(Math.hypot(...v)).toBeCloseTo(1);
  });
});
