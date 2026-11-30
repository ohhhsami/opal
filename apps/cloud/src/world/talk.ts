// Talking by distance: who is near enough to read, and how fast anyone may speak. Pure, so it is tested as it is.
import { reactionOf, tidy, WORLD_TALK } from "@egg/schema/world";

export type At = { x: number; y: number; z: number };
export const far2 = (a: At, b: At): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** The nearest few within a radius, nearest first. Ties go by id, so two askers agree. `first` are placed before the rest whatever their distance. */
export function nearest<T extends At & { id: string }>(centre: At, others: Iterable<T>, radius: number, most: number, first?: (one: T) => boolean): T[] {
  const reach = radius * radius;
  const found: { one: T; d: number }[] = [];
  for (const one of others) {
    const d = far2(centre, one);
    if (d <= reach) found.push({ one, d });
  }
  found.sort((a, b) => (first ? Number(first(b.one)) - Number(first(a.one)) : 0) || a.d - b.d || a.one.id.localeCompare(b.one.id));
  return found.slice(0, most).map((f) => f.one);
}

/** When someone last spoke: anything, words, and everything in the last minute. */
export type Pace = { any: number; words: number; minute: number[] };
export const newPace = (): Pace => ({ any: 0, words: 0, minute: [] });

/** Null when they may speak now, else why not. A reaction may come faster than words. */
export function tooFast(pace: Pace, text: string, now: number): string | null {
  const reaction = reactionOf(text) !== null;
  while (pace.minute.length && now - pace.minute[0]! >= 60_000) pace.minute.shift();
  if (now - pace.any < WORLD_TALK.anyMs) return "Slower";
  if (!reaction && now - pace.words < WORLD_TALK.wordsMs) return "Slower";
  if (pace.minute.length >= WORLD_TALK.perMinute) return "Wait a minute";
  pace.any = now;
  if (!reaction) pace.words = now;
  pace.minute.push(now);
  return null;
}

/** What someone said, as it may be shown. Empty when there is nothing left. */
export const said = (text: unknown): string => tidy(text, WORLD_TALK.sayMax);
