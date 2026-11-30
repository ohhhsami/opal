// Requests: what the owner asked for, kept until it is really done (plan/26-several-at-once.md). A run saying it is
// done is not enough: its work must have landed, or its answer come back. Anything else stays open and in view, and
// the hatchling is reminded of it, until it is done or the owner drops it. Only the owner drops one.
import { newId, type OwnerRequest, type RequestStatus } from "@egg/schema";
import type { Judge } from "../judges/index.ts";
import type { Services } from "../services.ts";
import { shortTitle } from "./topics.ts";

/** How a run ended, for the requests it carried. */
export type RunEnd = { status: string; merged: boolean; held: boolean; said: string; cancelled: boolean };

const JUDGE_MS = 4000;
const SURE = 0.6;
const OPEN: RequestStatus[] = ["working", "waiting", "open"];
const NOTE = { failed: "It went wrong", stopped: "Stopped before it was done", budget: "Ran out of budget", held: "Waiting for your choice", you: "Waiting for you", part: "Part of it is left", data: "Some of it was not saved" };

export class Requests {
  private s: Services;
  constructor(services: Services) { this.s = services; }
  private get db() { return this.s.egg.db; }

  private row(r: Record<string, unknown>): OwnerRequest {
    return { id: String(r.id), at: String(r.at), hatchling: String(r.hatchling), title: shortTitle(String(r.text)), text: String(r.text), run: (r.run as string | null) ?? null, topic: (r.topic as string | null) ?? null, status: r.status as RequestStatus, note: (r.note as string | null) ?? null };
  }

  /** What is not done yet in a conversation, oldest first. */
  pending(thread: string, hatchling?: string): OwnerRequest[] {
    const marks = OPEN.map(() => "?").join(", ");
    return this.db.all<Record<string, unknown>>(`SELECT * FROM requests WHERE thread = ? AND status IN (${marks}) ${hatchling ? "AND hatchling = ?" : ""} ORDER BY at`, thread, ...OPEN, ...(hatchling ? [hatchling] : [])).map((r) => this.row(r));
  }

  get(id: string): OwnerRequest | undefined { const r = this.db.get<Record<string, unknown>>("SELECT * FROM requests WHERE id = ?", id); return r && this.row(r); }
  private threadOf(id: string): string | undefined { return this.db.get<{ thread: string }>("SELECT thread FROM requests WHERE id = ?", id)?.thread; }

  /** Tells the page what is not done in the conversation in front of it. */
  tell(thread = this.s.stage.thread): void { if (thread === this.s.stage.thread) this.s.egg.stream.emit({ type: "requests", requests: this.pending(thread) }); }

  private set(id: string, status: RequestStatus, note: string | null, run?: string | null): void {
    this.db.run(`UPDATE requests SET status = ?, note = ?, updated = ?${run !== undefined ? ", run = ?" : ""} WHERE id = ?`, status, note, new Date().toISOString(), ...(run !== undefined ? [run] : []), id);
    this.tell(this.threadOf(id));
  }

  /**
   * A run begins for something the owner asked. Work a stopped run left for it (`carried`) comes with it, so nothing
   * the owner asked is dropped because they spoke again. A run that picks up a request names it in `again`.
   */
  opened(thread: string, hatchling: string, text: string, run: string, topic?: string, again?: string): void {
    const now = new Date().toISOString();
    if (again && this.get(again)) this.set(again, "working", null, run);
    else this.db.run("INSERT INTO requests (id, at, thread, hatchling, text, run, topic, status, note, updated) VALUES (?, ?, ?, ?, ?, ?, ?, 'working', NULL, ?)", newId("rq"), now, thread, hatchling, text.slice(0, 2000), run, topic ?? null, now);
    this.db.run("UPDATE requests SET run = ?, status = 'working', note = NULL, updated = ? WHERE thread = ? AND hatchling = ? AND note = 'carried' AND status = 'open'", run, now, thread, hatchling);
    this.tell(thread);
  }

  /** The run is about to be stopped for new words that do not cancel it: what it carried goes to the next run. */
  carry(run: string): void { this.db.run("UPDATE requests SET status = 'open', note = 'carried', updated = ? WHERE run = ? AND status = 'working'", new Date().toISOString(), run); }

  /** The owner drops a request, or stops its work. */
  drop(id: string): boolean {
    const r = this.get(id);
    if (!r || !OPEN.includes(r.status)) return false;
    this.set(id, "dropped", null);
    return true;
  }

  /** What is not done, for the hatchling's own memory at the start of its turn. */
  reminder(thread: string, hatchling: string, run: string): string {
    const left = this.pending(thread, hatchling).filter((r) => r.run !== run && r.status !== "working");
    if (!left.length) return "";
    return `Still not done for the user in this conversation. Do not forget them: finish one when the user's words are about it, and say so when you do.\n${left.slice(-6).map((r) => `- "${r.text.replace(/\s+/g, " ").slice(0, 240)}"${r.note ? ` (${r.note.toLowerCase()})` : ""}`).join("\n")}`;
  }

  /** A run ended. Its requests are done only when its work is really in, or its answer came back. */
  async ended(run: string, end: RunEnd, judge: Judge): Promise<void> {
    const mine = this.db.all<Record<string, unknown>>("SELECT * FROM requests WHERE run = ? AND status = 'working'", run).map((r) => this.row(r));
    if (!mine.length) return;
    const data = !!this.db.meta(`landdata:${run}`);
    for (const r of mine) {
      if (end.cancelled) this.set(r.id, "dropped", null);
      else if (end.status === "stopped") this.set(r.id, "open", NOTE.stopped);
      else if (end.status === "failed") this.set(r.id, "open", NOTE.failed);
      else if (end.status === "over-budget") this.set(r.id, "open", NOTE.budget);
      else if (end.held) this.set(r.id, "waiting", NOTE.held);
      else if (data) this.set(r.id, "open", NOTE.data);
      else {
        const left = await this.left(judge, r.text, end.said);
        this.set(r.id, left === "you" ? "waiting" : left === "part" ? "open" : "done", left === "you" ? NOTE.you : left === "part" ? NOTE.part : null);
      }
    }
  }

  /** Whether the reply finished the request, waits on the owner, or left part of it. Without a sure judge: finished. */
  private async left(judge: Judge, asked: string, said: string): Promise<"done" | "you" | "part"> {
    if (!said.trim()) return "done";
    const answers = await Promise.race([
      judge(`The user asked:\n${asked.slice(0, 800)}\n\nThe hatchling's last reply:\n${said.slice(0, 1200)}`, [{
        type: "choice", name: "left", instructions: "After this reply, is what the user asked for done?",
        choices: [
          { value: "done", description: "Done, or fully answered." },
          { value: "you", description: "It waits for the user: an approval, a choice or an answer the reply asks for before it goes on." },
          { value: "part", description: "Part of what was asked is not done, and the reply does not wait for the user." },
        ],
      }]).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), JUDGE_MS).unref()),
    ]);
    const a = answers?.find((x) => x.type === "choice" && x.name === "left");
    return a?.type === "choice" && a.confidence >= SURE && (a.choice === "you" || a.choice === "part") ? a.choice : "done";
  }
}
