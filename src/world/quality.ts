// Graphics quality: how much the world draws. Picked in Settings (Auto by default).

export type QualityChoice = 'auto' | 'low' | 'medium' | 'high';
export type QualityLevel = Exclude<QualityChoice, 'auto'>;

export interface Quality {
  level: QualityLevel;
  /** Highest pixel ratio the world is drawn at. The game lowers it by itself if frames drop. */
  maxPixelRatio: number;
  antialias: boolean;
  /** Shadow map size, 0 for no shadows. */
  shadowSize: number;
  /** Grass blades: a square of side x side blades, size metres across, around the camera. */
  grassSide: number;
  grassSize: number;
  /** Share of the world's trees and rocks drawn (near ones always are). */
  farTrees: number;
  /** Trees closer than this (metres) get their full shape, nearest first, as many as fit in nearTriangles;
   *  the rest get a simpler one (src/world/trees.ts), so a thicker forest never costs more. The simpler
   *  ones cast shadows only if farShadows. */
  treeDetail: number;
  nearTriangles: number;
  farShadows: boolean;
  /** Ferns are drawn this far from the camera (metres), rocks this far (boulders a little further; within
   *  rockDetail in their full shape, with shadows), and sticks and pebbles this far. */
  fernRange: number;
  rockRange: number;
  rockDetail: number;
  litterRange: number;
  /** Terrain grid: metres per square. */
  terrainStep: number;
  /** Other people: how many bodies at once (the nearest), and whether they cast shadows. */
  people: { bodies: number; shadows: boolean };
}

export const QUALITY: Record<QualityLevel, Quality> = {
  low: { level: 'low', maxPixelRatio: 1, antialias: false, shadowSize: 0, grassSide: 150, grassSize: 18, farTrees: 0.35, treeDetail: 30, nearTriangles: 70_000, farShadows: false, fernRange: 14, rockRange: 35, rockDetail: 8, litterRange: 10, terrainStep: 2, people: { bodies: 8, shadows: false } },
  medium: { level: 'medium', maxPixelRatio: 1.5, antialias: false, shadowSize: 1024, grassSide: 210, grassSize: 23, farTrees: 0.6, treeDetail: 45, nearTriangles: 140_000, farShadows: true, fernRange: 16, rockRange: 45, rockDetail: 14, litterRange: 15, terrainStep: 1.5, people: { bodies: 12, shadows: false } },
  high: { level: 'high', maxPixelRatio: 2, antialias: true, shadowSize: 2048, grassSide: 300, grassSize: 30, farTrees: 1, treeDetail: 80, nearTriangles: 450_000, farShadows: true, fernRange: 26, rockRange: 80, rockDetail: 24, litterRange: 26, terrainStep: 1, people: { bodies: 24, shadows: true } },
};

const KEY = 'next-life:quality';

/** The saved choice, or a test override in the address (?quality=low). */
export function loadQualityChoice(search = ''): QualityChoice {
  const fromUrl = new URLSearchParams(search).get('quality');
  if (fromUrl && isChoice(fromUrl)) return fromUrl;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && isChoice(saved)) return saved;
  } catch {
    // Storage can be blocked: fall back to Auto.
  }
  return 'auto';
}

export function saveQualityChoice(choice: QualityChoice): void {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Nothing to do: it just won't be remembered.
  }
}

function isChoice(v: string): v is QualityChoice {
  return v === 'auto' || v === 'low' || v === 'medium' || v === 'high';
}

/** Auto: phones and tablets get Medium, computers High. */
export function resolveQuality(choice: QualityChoice): Quality {
  if (choice !== 'auto') return QUALITY[choice];
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = typeof innerWidth === 'number' && Math.min(innerWidth, innerHeight) < 700;
  return coarse || small ? QUALITY.medium : QUALITY.high;
}
