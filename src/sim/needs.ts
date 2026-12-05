// A person's needs in real time: health, hunger, thirst and energy (content/needs.json, docs/design/needs.md).
// Plain TypeScript: the server decides them, and the game runs the same rules to show them smoothly in between.
import data from '../../content/needs.json';

/** What the person is doing, which sets how fast their needs drop. Standing still is 'idle'. */
export type Activity = 'idle' | 'walk' | 'run';
/** Gaits as sent over the network: 0 idle, 1 walk, 2 run. */
export const GAITS: readonly Activity[] = ['idle', 'walk', 'run'];

/** Every need, 0 (empty) to 100 (full). */
export type Needs = Record<string, number>;

interface NeedRule {
  start: number;
  perHour?: Record<Activity, number>;
  whenEmpty?: { healthPerHour: number; noRunning?: boolean };
}

const RULES = data.needs as Record<string, NeedRule>;
/** The needs in the order the game shows them. */
export const NEED_ORDER: readonly string[] = data.order;
export const HEALTH = 'health';
const SECONDS_PER_HOUR = 3600;

export function freshNeeds(): Needs {
  const out: Needs = {};
  for (const id of NEED_ORDER) out[id] = RULES[id].start;
  return out;
}

/** Fills in any need missing from saved data (a need added later starts full). */
export function completeNeeds(saved: Partial<Needs> | null | undefined): Needs {
  const out = freshNeeds();
  for (const id of NEED_ORDER) {
    const v = saved?.[id];
    if (typeof v === 'number' && Number.isFinite(v)) out[id] = Math.min(100, Math.max(0, v));
  }
  return out;
}

/** False while an empty need stops running (empty energy). */
export function canRun(needs: Needs): boolean {
  for (const id of NEED_ORDER) {
    if (RULES[id].whenEmpty?.noRunning && needs[id] <= 0) return false;
  }
  return true;
}

export interface Outcome {
  needs: Needs;
  /** Seconds from the start until death, when the person dies within the time. */
  diedAfter?: number;
  /** The need that killed them. */
  cause?: string;
}

/**
 * Needs after some seconds of one activity. Exact: needs drop in straight lines, so this steps from one
 * need running out to the next rather than in small time steps.
 */
export function advanceNeeds(start: Needs, activity: Activity, seconds: number): Outcome {
  const needs = completeNeeds(start);
  let left = Math.max(0, seconds) / SECONDS_PER_HOUR;
  let done = 0;
  if (needs[HEALTH] <= 0) return { needs, diedAfter: 0, cause: emptiest(needs) };
  // At most one step per need running out, plus the last.
  for (let guard = 0; guard < NEED_ORDER.length + 2 && left > 0; guard++) {
    const act = activity === 'run' && !canRun(needs) ? 'walk' : activity;
    let healthRate = 0;
    let step = left;
    for (const id of NEED_ORDER) {
      const rule = RULES[id];
      if (needs[id] <= 0) {
        healthRate += rule.whenEmpty?.healthPerHour ?? 0;
      } else {
        const rate = rule.perHour?.[act] ?? 0;
        if (rate > 0) step = Math.min(step, needs[id] / rate);
      }
    }
    if (healthRate > 0) step = Math.min(step, needs[HEALTH] / healthRate);
    for (const id of NEED_ORDER) {
      if (id === HEALTH || needs[id] <= 0) continue;
      const rate = RULES[id].perHour?.[act] ?? 0;
      needs[id] = Math.max(0, needs[id] - rate * step);
      if (needs[id] < 1e-9) needs[id] = 0;
    }
    needs[HEALTH] = Math.max(0, needs[HEALTH] - healthRate * step);
    if (needs[HEALTH] < 1e-9) needs[HEALTH] = 0;
    done += step;
    left -= step;
    if (needs[HEALTH] <= 0) return { needs, diedAfter: done * SECONDS_PER_HOUR, cause: emptiest(needs) };
  }
  return { needs };
}

/** Seconds until the person dies doing this, and of what. Infinity if nothing would kill them. */
export function secondsUntilDeath(start: Needs, activity: Activity): { seconds: number; cause?: string } {
  // Long enough for anything to run out: the slowest need at the slowest rate, then the slowest death.
  const out = advanceNeeds(start, activity, 10 * 365 * 24 * SECONDS_PER_HOUR);
  return out.diedAfter === undefined ? { seconds: Infinity } : { seconds: out.diedAfter, cause: out.cause };
}

/** The empty need that drains health fastest: what someone dies of. */
function emptiest(needs: Needs): string | undefined {
  let best: string | undefined;
  let rate = 0;
  for (const id of NEED_ORDER) {
    const r = needs[id] <= 0 ? (RULES[id].whenEmpty?.healthPerHour ?? 0) : 0;
    if (r > rate) {
      rate = r;
      best = id;
    }
  }
  return best;
}
