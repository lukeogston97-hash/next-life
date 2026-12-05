// Words players see, from content/words.json (so they can be changed without touching the game).
import words from '../../content/words.json';

export const W = words;

/** Fills {n}, {time} and the like in a line. */
export function fill(line: string, values: Record<string, string | number>): string {
  return line.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));
}

/** A length of time in the largest two units: "2 days, 19 hours", "5 hours, 3 minutes", "12 minutes". */
export function duration(ms: number): string {
  const t = W.time;
  const unit = (n: number, one: string, many: string) => fill(n === 1 ? one : many, { n });
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return [unit(days, t.day, t.days), hours ? unit(hours, t.hour, t.hours) : ''].filter(Boolean).join(', ');
  if (hours > 0) return [unit(hours, t.hour, t.hours), mins ? unit(mins, t.minute, t.minutes) : ''].filter(Boolean).join(', ');
  return unit(Math.max(1, mins), t.minute, t.minutes);
}
