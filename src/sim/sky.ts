// Where the sun and moon are, worked out for the world's real time and place.
// Plain TypeScript (no three.js) so the server can share it later.
import { getMoonIllumination, getMoonPosition, getPosition } from 'suncalc';
import { WORLD_LAT, WORLD_LNG } from './clock';

export type Vec3 = [number, number, number];

export interface SkyState {
  /** Unit vector towards the sun. +X is east, +Y up, -Z north. */
  sunDir: Vec3;
  /** Sun height above the horizon, degrees. */
  sunAltitude: number;
  /** Unit vector towards the moon. */
  moonDir: Vec3;
  moonAltitude: number;
  /** How much of the moon is lit, 0 (new) to 1 (full). */
  moonLit: number;
}

const RAD = Math.PI / 180;

/** Altitude and azimuth (degrees, azimuth clockwise from north) to a world direction. */
export function toDirection(altitudeDeg: number, azimuthDeg: number): Vec3 {
  const alt = altitudeDeg * RAD;
  const az = azimuthDeg * RAD;
  return [Math.cos(alt) * Math.sin(az), Math.sin(alt), -Math.cos(alt) * Math.cos(az)];
}

export function skyAt(date: Date, lat = WORLD_LAT, lng = WORLD_LNG): SkyState {
  const sun = getPosition(date, lat, lng);
  const moon = getMoonPosition(date, lat, lng);
  const lit = getMoonIllumination(date);
  return {
    sunDir: toDirection(sun.altitude, sun.azimuth),
    sunAltitude: sun.altitude,
    moonDir: toDirection(moon.altitude, moon.azimuth),
    moonAltitude: moon.altitude,
    moonLit: lit.fraction,
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How light it is, from the sun and moon heights. Used for the lights, the exposure and the stars.
 * day: 1 in full daylight. twilight: the glow either side of sunset and sunrise. night: 1 once it's dark.
 */
export function lightLevels(s: SkyState) {
  const alt = s.sunAltitude;
  const day = smooth(-4, 10, alt);
  const twilight = smooth(-15, -3, alt) * (1 - smooth(-1, 7, alt));
  const night = 1 - smooth(-15, -7, alt);
  const moonUp = smooth(-1, 10, s.moonAltitude) * s.moonLit;
  return { day, twilight, night, moonUp };
}

/** How bright the picture is drawn: like eyes getting used to the dark as the sun goes down. */
export function exposureFor(sunAltitude: number): number {
  const stops: [number, number][] = [
    [-14, 2.7],
    [-8, 2.2],
    [-4, 1.45],
    [0, 0.85],
    [6, 0.6],
    [15, 0.5],
  ];
  if (sunAltitude <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [a1, e1] = stops[i];
    if (sunAltitude <= a1) {
      const [a0, e0] = stops[i - 1];
      return e0 + ((e1 - e0) * (sunAltitude - a0)) / (a1 - a0);
    }
  }
  return stops[stops.length - 1][1];
}
