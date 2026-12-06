// The conversation sends its own content (plan/17-conversation.md). Memory is what a hatchling keeps of its own
// turns. The thread is what the user reads: every line and card in it, whoever wrote it. The two are kept apart.
// Each turn in a conversation is given the thread's rows it was not given yet, and all of it when its memory is new,
// was lost or changed. Nothing here guesses what a memory already holds: when unsure, a row is given again.
import type { Bubble, Card } from "@egg/schema";
import type { Services } from "../services.ts";

/** The lines one turn carries at most, how long each may be, and how many rows back a new memory reads. Older ones are counted. */
const MOST = 60;
const LONG = 700;
const BACK = 600;
/** Work nobody said in a conversation: it runs with no thread to read. Every other kind of turn reads its thread. */
const UNSAID = ["bus", "schedule", "growth", "review", "action"];
/** How a line that is not plain talk is marked, as the user sees it marked. A kind not listed is marked by its own name. */
const KINDS: Record<string, string> = { task: "task update", review: "review", schedule: "routine", growth: "growth", action: "action", bus: "arrival", message: "helper message", approval: "after a card" };

type Mark = { row: number; session: string };
type Row = { rowid: number; kind: "bubble" | "card"; json: string };

const key = (memory: string, thread: string) => `heard:${memory}|${thread}`;
const flat = (text: string, long: number): string => { const t = text.replace(/\s+/g, " ").trim(); return t.length > long ? `${t.slice(0, long - 1)}…` : t; };
const select = (where: string) => `SELECT rowid, kind, json FROM stage WHERE thread = ? AND kind IN ('bubble','card') ${where}`;

/** One row of a thread as a line, marked with who wrote it. Null when it says nothing. `me` reads its own as "You". */
function line(s: Services, row: Row, me: string, long: number): string | null {
  const name = (id = "h_first") => id === me ? "You" : s.egg.definition.hatchlings[id]?.name || (id === "h_first" ? "Opal" : "A helper");
  if (row.kind === "card") {
    const card = JSON.parse(row.json) as Card;
    const c = card.content;
    const text = [c.title, c.question, c.options?.length ? `(${c.options.join(" / ")})` : "", c.text, ...(c.items ?? []).map((i) => [i.label, i.text].filter(Boolean).join(": "))].filter(Boolean).join(" ");
    const by = name(card.by ?? "h_first");
    return text.trim() ? `${by === "You" ? "Your card" : `Card from ${by}`}: ${flat(text, long)}` : null;
  }
  const b = JSON.parse(row.json) as Bubble;
  const text = [b.text, ...(b.attachments ?? []).map((f) => `[file: ${f.name}]`)].filter(Boolean).join(" ");
  if (b.mark || !text.trim()) return null;
  const kind = b.source && b.source !== "chat" ? b.source : "";
  if (b.who === "user") return `${kind === "approval" ? "User, answering a card" : kind ? `User (${KINDS[kind] ?? kind})` : "User"}: ${flat(text, long)}`;
  const who = name(b.hatchling);
  const head = kind === "computer" ? `${who === "You" ? "Your" : `${who}'s`} computer` : `${who}${kind ? `, ${KINDS[kind] ?? kind}` : ""}`;
  return `${head}${b.topic ? ` (${b.topic})` : ""}: ${flat(text, long)}`;
}

/** Whether a turn from this source is part of a conversation, and so reads its thread. */
export const readsThread = (source: string): boolean => !UNSAID.includes(source);

/** The whole thread, nothing cut, for a run that starts with a clear head. */
export function threadWhole(s: Services, thread: string, me = "h_first"): string {
  return s.egg.db.all<Row>(`${select("")} ORDER BY rowid`, thread).map((r) => line(s, r, me, Number.POSITIVE_INFINITY)).filter((l) => l !== null).join("\n");
}

/**
 * What the thread gives a turn: the rows this memory was not given yet, or the thread itself when `session`, the
 * memory the turn resumes, is none or is not the one the rows were last given to. `upTo` goes to `threadKept`.
 */
export function threadContent(s: Services, memory: string, thread: string, me: string, request: string, session: string | null): { text: string; upTo: number } {
  const db = s.egg.db;
  const mark = JSON.parse(db.meta(key(memory, thread)) ?? "null") as Mark | null;
  const upTo = db.get<{ row: number | null }>("SELECT MAX(rowid) AS row FROM stage")?.row ?? 0;
  const since = mark && session && mark.session === session ? mark.row : null;
  const rows = since === null ? db.all<Row>(`${select("")} ORDER BY rowid DESC LIMIT ?`, thread, BACK).reverse() : db.all<Row>(`${select("AND rowid > ?")} ORDER BY rowid`, thread, since);
  const more = since === null && rows.length === BACK;
  // The turn itself comes after this note, as the request: the user's last line is not said twice.
  const last = rows.at(-1);
  if (last?.kind === "bubble") {
    const b = JSON.parse(last.json) as Bubble;
    if (b.who === "user" && (!b.source || b.source === "chat") && b.text.trim() === request.trim()) rows.pop();
  }
  const lines = rows.map((r) => line(s, r, me, LONG)).filter((l) => l !== null);
  if (!lines.length) return { text: "", upTo };
  const left = lines.length - MOST;
  const head = since === null ? "This conversation so far, as the user reads it." : "Written in this conversation since your last turn, as the user reads it.";
  return { upTo, text: [
    `${head} Lines marked You are yours. All of it is known to you: never say you cannot see it, and never ask the user to repeat it. It is not a new request.`,
    left > 0 || more ? "(Earlier lines are left out.)" : "",
    ...lines.slice(-MOST),
  ].filter(Boolean).join("\n") };
}

/**
 * Called when a turn ended with its memory saved as `session`: the rows up to `upTo` are in that memory now. What
 * the run wrote itself after that is in it too. Anything else written meanwhile is given next turn, with those lines.
 */
export function threadKept(s: Services, memory: string, thread: string, upTo: number, run: string, session: string): void {
  const after = s.egg.db.all<Row>(`${select("AND rowid > ?")} ORDER BY rowid`, thread, upTo);
  const own = after.every((r) => r.kind === "bubble" && (JSON.parse(r.json) as Bubble).run === run);
  s.egg.db.setMeta(key(memory, thread), JSON.stringify({ row: own ? after.at(-1)?.rowid ?? upTo : upTo, session } satisfies Mark));
}

/** A memory made for one job is gone: so is the note of what it was given. */
export const threadForgot = (s: Services, memory: string, thread: string): void => { s.egg.db.run("DELETE FROM meta WHERE key = ?", key(memory, thread)); };
