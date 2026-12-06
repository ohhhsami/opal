// Topics: the pieces of work a hatchling does beside its own (plan/26-several-at-once.md). Each has a short name and
// a memory of its own that outlasts its run, so the owner can come back to it later and it is picked up again.
// They belong to one conversation and are kept in meta, newest last.
import type { Egg } from "../egg.ts";

export type Topic = { id: string; hatchling: string; title: string; named: boolean; memory: string; request: string; said: string; status: string; at: string };

const FILLER = /^(hello|hi|hey|ok(ay)?|so|um+|uh+|well|yeah|oh|and|also|anyway|separately|then|now|next|first|please|can you|could you|would you|will you|i want( you)? to|i need( you)? to|i('d| would) like( you)? to|i want|help me|sort of|like|just)[\s,.]+/i;
/** The asking, before the thing asked for: "write me a", "plan a", "research the". */
const ASK = /^(write|build|make|create|plan|design|draft|give|find|get|research|look up|set up|track|show|add|put together)( me| us)?( up)?( an?| the| some| my)?\s+/i;

/** A name for work from the words that asked for it: a few words, the filler and the asking taken off. */
export function shortTitle(request: string): string {
  let s = request.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 8 && FILLER.test(s); i++) s = s.replace(FILLER, "");
  const bare = s.replace(ASK, "").replace(/^(an? )?(way|place|page|app) to\s+/i, "");
  if (bare.split(" ").length >= 2) s = bare;
  for (let i = 0; i < 4 && FILLER.test(s) && s.split(" ").length > 2; i++) s = s.replace(FILLER, "");
  const kept = s.replace(/[.?!,;:].*$/, "").split(" ").filter(Boolean).slice(0, 4);
  // A name never ends on a small joining word.
  while (kept.length > 1 && /^(with|for|to|of|and|or|the|an?|my|in|on|at|by|from|that)$/i.test(kept.at(-1)!)) kept.pop();
  const words = kept.join(" ");
  const t = (words || request.trim()).slice(0, 28);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * The one memory a helper keeps of everything it is handed in a conversation (plan/26-several-at-once.md): the next
 * piece of work there, and the turn that brings back what its computer found, go on from what it already knows.
 * Nothing when a run of its is on that memory now: two runs never share one.
 */
export function workMemory(active: { work?: string }[], h: { kind: string }, thread: string, input: { here?: boolean; make?: boolean; memory?: string; topic?: string }): string | undefined {
  if (h.kind === "first" || !input.here || input.make || input.memory || input.topic) return undefined;
  const key = `work:${thread}`;
  return active.some((a) => a.work === key) ? undefined : key;
}

export class Topics {
  private egg: Egg;
  constructor(egg: Egg) { this.egg = egg; }

  private key(thread: string): string { return `topics:${thread}`; }
  private all(thread: string): Topic[] { return JSON.parse(this.egg.db.meta(this.key(thread)) ?? "[]") as Topic[]; }
  private save(thread: string, list: Topic[]): void { this.egg.db.setMeta(this.key(thread), JSON.stringify(list)); }

  create(thread: string, hatchling: string, id: string, request: string, title?: string, memory = `topic:${id}`): Topic {
    const t: Topic = { id, hatchling, title: title?.trim().slice(0, 28) || shortTitle(request), named: !!title?.trim(), memory, request, said: "", status: "running", at: new Date().toISOString() };
    const list = this.all(thread);
    // Every topic and its memory is kept: nothing the owner asked for is forgotten to save room.
    this.save(thread, [...list, t]);
    return t;
  }

  get(thread: string, id: string): Topic | undefined { return this.all(thread).find((t) => t.id === id); }

  update(thread: string, id: string, change: Partial<Topic>): Topic | undefined {
    const list = this.all(thread);
    const i = list.findIndex((t) => t.id === id);
    if (i < 0) return undefined;
    list[i] = { ...list[i]!, ...change, at: new Date().toISOString() };
    this.save(thread, list);
    return list[i];
  }

  /** The work a hatchling finished in this conversation, newest first: what new words may come back to. */
  recent(thread: string, hatchling: string, busy: Set<string>): Topic[] {
    return this.all(thread).filter((t) => t.hatchling === hatchling && !busy.has(t.id)).reverse();
  }
}
