// The floor: one hatchling at a time talks to you and moves what is on your screen. It is the one the line talks
// to. Any other that has something for you waits with its face by the line until you turn to it, by pressing the
// face or saying its name (plan/26-several-at-once.md).
import type { Definition } from "@egg/schema";
import { getState, type Nav, setState } from "../state.ts";

/** What a hatchling without the floor is holding for you: the last things it said, and what it wanted to show. */
export type Raised = { at: number; said: string[]; card?: string };

const KIND: Record<string, string> = { first: "Opal", keeper: "Keeper", tidier: "Tidier", analyst: "Analyst", reviewer: "Reviewer", grounder: "Grounder", researcher: "Researcher" };

/** What a hatchling is called: the name the owner gave it, or its kind. */
export const nameOf = (definition: Definition, id: string): string => { const h = definition.hatchlings[id]; return h ? h.name ?? KIND[h.kind] ?? "Helper" : "Helper"; };

/** Who has the floor. Nobody in particular while a talk between several is open. */
export const floorOf = (nav: Pick<Nav, "to" | "talk">, definition: Definition): string | null => (nav.talk ? null : nav.to && definition.hatchlings[nav.to] ? nav.to : "h_first");
export const floor = (): string | null => floorOf(getState().nav, getState().definition);
/** May this hatchling speak aloud and move the screen right now. */
export const hasFloor = (hatchling: string | undefined): boolean => (hatchling ?? "h_first") === floor();

/** A hatchling without the floor has something for you. */
export function raise(hatchling: string, what: { said?: string; card?: string }): void {
  if (!getState().definition.hatchlings[hatchling] || hasFloor(hatchling)) return;
  setState((s) => {
    const was = s.raised[hatchling];
    return { raised: { ...s.raised, [hatchling]: { at: was?.at ?? Date.now(), said: what.said ? [...(was?.said ?? []), what.said].slice(-3) : was?.said ?? [], card: what.card ?? was?.card } } };
  });
}

const distance = (a: string, b: string): number => {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return 2;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j);
};

const LEAD = /^(?:(?:hey|hi|ok|okay|yo|and|now|so)[\s,]+)?(?:(?:(?:let me |i want to |can i )?(?:talk|speak|switch|go|get|back|over|turn)(?: back| over)? (?:to|with)|ask|call|what about|how about|your turn|go ahead|go on)[\s,]+)?/i;
const TAIL = /^(?:please|now|go on|go ahead|your turn|you can (?:talk|speak|go)|what(?:'s| is) up|yes)?$/i;

/**
 * A turn that calls a hatchling by name: "Pip", "switch to Pip", "Pip, what did you find". Returns who, and what is
 * left for it to hear. A name the owner gave may be a little misheard, and needs no comma after it. A hatchling
 * known only by its kind is called with one, or by asking for it, since its name is an ordinary word.
 */
export function named(text: string, definition: Definition): { hatchling: string; rest: string } | null {
  const said = text.trim().replace(/^[\s"'“”]+/, "");
  const lead = LEAD.exec(said)?.[0] ?? "";
  const asked = /\w{3}/.test(lead.replace(/^(?:hey|hi|ok|okay|yo|and|now|so)[\s,]+/i, ""));
  const after = said.slice(lead.length);
  let best: { hatchling: string; rest: string; score: number } | null = null;
  for (const h of Object.values(definition.hatchlings)) {
    const name = h.kind === "first" && /^opal\b/i.test(after) ? "Opal" : nameOf(definition, h.id).trim();
    if (name.length < 2) continue;
    const words = name.split(/\s+/).length;
    const m = new RegExp(`^((?:\\S+\\s+){${words - 1}}[^\\s,.:;!?]+)([,.:;!?]*)\\s*([\\s\\S]*)$`).exec(after);
    if (!m) continue;
    const [, heard = "", mark = "", rest = ""] = m;
    const a = heard.toLowerCase().replace(/[’']s$/, ""), b = name.toLowerCase();
    const exact = a === b;
    const near = !exact && !!h.name && b.length >= 4 && distance(a, b) === 1;
    if (!exact && !near) continue;
    const alone = TAIL.test(rest.replace(/[.!?]+$/, "").trim());
    const called = asked || alone || /[,:]/.test(mark) || !!lead;
    // A given name at the start is enough. Anything less sure needs the call to be plain.
    if (!(called || (exact && !!h.name))) continue;
    if (near && !(asked || alone || /[,:]/.test(mark))) continue;
    const score = (exact ? 2 : 1) + (called ? 1 : 0);
    if (!best || score > best.score) best = { hatchling: h.id, rest: alone ? "" : rest.trim(), score };
  }
  return best && { hatchling: best.hatchling, rest: best.rest };
}
