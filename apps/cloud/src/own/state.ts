// The rules of the small state everyone in a world of their own agrees on (plan/36-own-worlds.md): who may set what,
// and what goes when a person leaves. Pure: it knows nothing of sockets or storage.
import type { OwnRole, OwnWorld } from "@egg/schema/own-world";

/** What a key holds, and who put it there. */
export type Held = { value: unknown; by: string };
export type Asker = { id: string; guest: boolean };
export type Verdict = { ok: true; value: unknown; drop: string[] } | { ok: false };

const KEY = /^[A-Za-z0-9_.:-]{1,120}$/;
const no: Verdict = { ok: false };
const builds = (role: OwnRole): boolean => role === "owner" || role === "edit";

/** What this person is to this world. Editors are named, as they are on a published thing. */
export function roleIn(world: Pick<OwnWorld, "owner" | "editors">, me: { id: string; name: string } | null): OwnRole {
  if (!me) return "visit";
  if (me.id === world.owner.id) return "owner";
  return world.editors.includes(me.name) ? "edit" : "visit";
}

const seatsOf = (id: string, current: ReadonlyMap<string, Held>): string[] => [...current].filter(([key, held]) => key.startsWith("seat:") && held.value === id).map(([key]) => key);

/**
 * Whether this person may set this key, what it is set to, and what goes with it.
 * A body is taken only when it is free or already theirs, and taking one lets go of any other they were in.
 * Ready is only ever said for oneself. Everything else is anyone's who is signed in. A guest watches.
 */
export function mayPut(key: string, value: unknown, who: Asker, _role: OwnRole, current: ReadonlyMap<string, Held>): Verdict {
  if (who.guest || typeof key !== "string" || !KEY.test(key) || value === undefined) return no;
  if (key.startsWith("seat:")) {
    const held = current.get(key);
    if (held && held.value !== who.id) return no;
    return { ok: true, value: who.id, drop: seatsOf(who.id, current).filter((k) => k !== key) };
  }
  if (key.startsWith("ready:")) return key === `ready:${who.id}` ? { ok: true, value: true, drop: [] } : no;
  return { ok: true, value, drop: [] };
}

/** A body is left by whoever is in it, or emptied by someone who builds. Ready is one's own. The rest: anyone signed in. */
export function mayDrop(key: string, who: Asker, role: OwnRole, current: ReadonlyMap<string, Held>): boolean {
  if (who.guest || !current.has(key)) return false;
  if (key.startsWith("seat:")) return current.get(key)!.value === who.id || builds(role);
  if (key.startsWith("ready:")) return key === `ready:${who.id}`;
  return true;
}

/** What goes when a person leaves: the body they were in, and that they were ready. */
export const leaving = (id: string, current: ReadonlyMap<string, Held>): string[] => [...seatsOf(id, current), ...(current.has(`ready:${id}`) ? [`ready:${id}`] : [])];

/** Bodies and readiness left behind by people who are no longer here: a window that died without saying so. */
export function orphans(current: ReadonlyMap<string, Held>, here: ReadonlySet<string>): string[] {
  return [...current].filter(([key, held]) => (key.startsWith("seat:") && !here.has(String(held.value))) || (key.startsWith("ready:") && !here.has(key.slice(6)))).map(([key]) => key);
}

export const mayReset = (role: OwnRole): boolean => builds(role);
/** A reset takes away everything a visit changed. People stay in the bodies they are in. */
export const resetKeys = (current: ReadonlyMap<string, Held>): string[] => [...current.keys()].filter((key) => !key.startsWith("seat:"));

/** How fast one person may change the state: a burst of rules firing is fine, a flood is not. */
export type Budget = { left: number; at: number };
export const BUDGET = { most: 120, perSecond: 40 };
export const newBudget = (now: number): Budget => ({ left: BUDGET.most, at: now });
export function spend(budget: Budget, now: number): boolean {
  budget.left = Math.min(BUDGET.most, budget.left + ((now - budget.at) / 1000) * BUDGET.perSecond);
  budget.at = now;
  if (budget.left < 1) return false;
  budget.left -= 1;
  return true;
}
