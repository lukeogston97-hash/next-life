// The world clock. One clock for everyone: Darwin time (UTC+9:30, no daylight saving).
// Plain TypeScript so the server can use it later. Players never see whose clock it is.

/** Minutes the world clock is ahead of UTC. */
export const WORLD_UTC_OFFSET_MIN = 9 * 60 + 30;

/** Where the world's sky is worked out from (Darwin). */
export const WORLD_LAT = -12.4634;
export const WORLD_LNG = 130.8456;

/**
 * A test-only clock: `?time=HH:MM` shows the world at that time of day (world clock) today,
 * then lets it run on in real time. Players always get the real time.
 */
export function parseTestTime(search: string, realNow: Date): Date | null {
  const raw = new URLSearchParams(search).get('time');
  if (!raw) return null;
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  // The world's date today, then that time of day on the world clock, as a real instant.
  const local = new Date(realNow.getTime() + WORLD_UTC_OFFSET_MIN * 60_000);
  const utcMidnightOfLocalDay = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(utcMidnightOfLocalDay + (h * 60 + min - WORLD_UTC_OFFSET_MIN) * 60_000);
}

/** Makes the world clock: real time, or the test time running on from when the page opened. */
export function makeClock(search = '', start = new Date()): () => Date {
  const test = parseTestTime(search, start);
  if (!test) return () => new Date();
  const shift = test.getTime() - start.getTime();
  return () => new Date(Date.now() + shift);
}

/** Hours and minutes on the world clock, for checks and tests. */
export function worldClockTime(date: Date): { hours: number; minutes: number } {
  const local = new Date(date.getTime() + WORLD_UTC_OFFSET_MIN * 60_000);
  return { hours: local.getUTCHours(), minutes: local.getUTCMinutes() };
}
