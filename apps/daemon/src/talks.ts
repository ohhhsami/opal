// Talks: every conversation that is not a thread with Opal. The user with one helper, two hatchlings
// on their own, a group of hatchlings with or without the user, or the user and one hatchling about one thing being
// made apart (makes.ts). A hatchling keeps its own memory across them; the
// talk carries what was said, and each turn in it is given the last of that.
import { gameTitle } from "./game-builds.ts";
import { createHash } from "node:crypto";
import { assistantName, type Bubble, type BubbleAttachment, newId, type TalkInfo } from "@egg/schema";
import type { Services } from "./services.ts";

type Row = { id: string; kind: TalkInfo["kind"]; members: string; user: number; created_at: string };

/** Who sent a message, and who is waiting on whom, so a hatchling is never asked by one it is waiting on. */
export type Chain = { depth: number; waiting: string[] };

export class Talks {
  private s: Services;
  constructor(s: Services) {
    this.s = s;
    s.stage.helperTalk = (h) => this.helper(h);
  }

  private get db() { return this.s.egg.db; }
  name(id: string): string { const h = this.s.egg.definition.hatchlings[id]; return h ? assistantName(h) : id; }

  private info(r: Row): TalkInfo {
    const n = this.db.get<{ last: string | null; count: number }>("SELECT MAX(at) AS last, COUNT(*) AS count FROM stage WHERE thread = ? AND kind = 'bubble'", r.id);
    const title = r.kind === "make" ? gameTitle(this.s, r.id) ?? this.s.makes.job(r.id)?.title : undefined;
    return { id: r.id, kind: r.kind, members: JSON.parse(r.members) as string[], user: !!r.user, at: n?.last ?? r.created_at, bubbles: n?.count ?? 0, ...(title ? { title } : {}) };
  }

  /** Every talk with something said in it, and every group the user started, newest first. */
  list(): TalkInfo[] {
    return this.db.all<Row>("SELECT * FROM talks").map((r) => this.info(r)).filter((t) => t.bubbles > 0 || (t.kind === "group" && t.user)).sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  get(id: string): TalkInfo | null { const r = this.db.get<Row>("SELECT * FROM talks WHERE id = ?", id); return r ? this.info(r) : null; }

  bubbles(id: string, limit = 80): Bubble[] {
    return this.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = 'bubble' AND thread = ? ORDER BY at DESC, rowid DESC LIMIT ?", id, limit).map((r) => JSON.parse(r.json) as Bubble).reverse();
  }

  private add(id: string, kind: TalkInfo["kind"], members: string[], user: boolean): string {
    const made = this.db.run("INSERT OR IGNORE INTO talks (id, kind, members, user, created_at) VALUES (?, ?, ?, ?, ?)", id, kind, JSON.stringify(members), user ? 1 : 0, new Date().toISOString());
    if (made.changes) this.s.egg.stream.emit({ type: "talks" });
    return id;
  }

  /** The user's conversation with one helper. There is one per helper, as it has one memory. */
  helper(h: string): string { return this.add(`w.${h}`, "helper", [h], true); }

  /** The user and one hatchling about one thing being made apart (makes.ts). */
  make(id: string, hatchling: string): string { return this.add(id, "make", [hatchling], true); }

  /** Two hatchlings on their own share one talk. Any other set shares one group, with or without the user. */
  between(members: string[], user: boolean): string {
    const set = [...new Set(members)].sort();
    if (set.length === 2 && !user) return this.add(`p.${set.join(".")}`, "pair", set, false);
    const same = this.db.all<Row>("SELECT * FROM talks WHERE kind = 'group' AND user = ?", user ? 1 : 0).find((r) => (JSON.parse(r.members) as string[]).sort().join() === set.join());
    return same?.id ?? this.add(newId("card").replace("card_", "g_"), "group", set, user);
  }

  remove(id: string): void {
    const t = this.get(id);
    if (!t || t.kind === "helper") throw new Error("This conversation cannot be removed");
    this.db.run("DELETE FROM stage WHERE thread = ?", id);
    this.db.run("DELETE FROM talks WHERE id = ?", id);
    this.s.egg.stream.emit({ type: "talks" });
  }

  /** The last of a talk, as lines a hatchling can read. */
  private transcript(id: string, dialogue: boolean, n = 12): string {
    const bubbles = dialogue ? this.s.stage.dialogue(id, n) : this.bubbles(id, n);
    return bubbles.filter((b) => !b.mark && b.text).map((b) => `${b.who === "user" ? "User" : this.name(b.hatchling ?? "")}: ${b.text}`).join("\n");
  }

  private brief(t: TalkInfo, me: string, dialogue = false): string {
    const others = t.members.filter((m) => m !== me).map((m) => `${this.name(m)} (${m})`);
    const who = [...(t.user ? ["the user"] : []), ...others].join(", ");
    return `This turn is in a conversation (${t.id}) with ${who}. Your final words are posted there: one or two short sentences. To ask the others something, use message with talk "${t.id}".\n\nSo far:\n${this.transcript(t.id, dialogue)}`;
  }

  /** The user says something in a talk. Every hatchling in it takes a turn. */
  say(id: string, text: string, screen?: string, attachments: BubbleAttachment[] = [], goal = false): void {
    const t = this.get(id);
    if (!t) throw new Error("There is no such conversation");
    this.s.phone.here();
    if (t.kind === "make") return this.s.makes.say(id, text, screen, attachments, goal);
    if (!t.user) { this.db.run("UPDATE talks SET user = 1 WHERE id = ?", id); t.user = true; this.s.egg.stream.emit({ type: "talks" }); }
    const steps = this.db.transaction(() => {
      this.s.stage.bubble("user", text, { talk: id, attachments: attachments.length ? attachments : undefined });
      const replyTo = this.s.runs.beginTurn(id, text);
      return t.members.map(h => {
        const extra = [this.brief(t, h, t.kind === "helper"), screen].filter(Boolean).join("\n\n");
        return this.s.steps.queue({ hatchling: h, request: text, origin:"chat", busy:"beside", replyTo, talk:id, extra, attachments, goal });
      });
    });
    for (const step of steps) void this.s.steps.dispatch(step);
  }

  /**
   * A hatchling's message to others, in a talk it is in or one between it and them. Each one it reaches takes a
   * turn there, and the message waits for their replies. A hatchling already waiting on this one is not asked again.
   */
  async send(from: string, message: { to?: string[]; talk?: string; text: string }, chain: Chain, sourceRun?: string): Promise<string> {
    // No limit on how far hatchlings hand a conversation on (the owner, 2026-11-30). One already waiting is not asked again.
    const hatchlings = this.s.egg.definition.hatchlings;
    let t = message.talk ? this.get(message.talk) : null;
    if (message.talk && (!t || !t.members.includes(from))) return "You are not in that conversation.";
    if (!t) {
      const to = (message.to ?? []).filter((id) => id !== from && hatchlings[id]);
      if (!to.length) return `Name who to talk to: ${Object.keys(hatchlings).filter((id) => id !== from).join(", ") || "there are no other helpers"}.`;
      t = this.get(this.between([from, ...to], false))!;
    }
    const talk = t;
    const request = sourceRun && (this.s.runs.requests.ofRun(sourceRun) ?? this.db.get<{id:string}>("SELECT id FROM work_steps WHERE run=?",sourceRun)?.id ?? sourceRun);
    const operation = request && createHash("sha256").update(JSON.stringify([request,from,talk.id,message.text])).digest("hex");
    const waiting = [...chain.waiting, from];
    const jobs = this.db.transaction(() => {
      if (!operation || !this.db.meta("message:" + operation)) {
        const bubble = this.s.stage.bubble("hatchling", message.text, { source: "message", hatchling: from, talk: talk.id });
        if (operation) this.db.setMeta("message:" + operation,bubble.id);
      }
      return talk.members.filter(m => m !== from).map(m => {
        const id = waiting.includes(m) ? null : this.s.steps.queue({ hatchling: m, request: `${this.name(from)} says: ${message.text}`,
          origin: "message", talk: talk.id, chain: { depth: chain.depth + 1, waiting }, extra: this.brief(talk,m) },
          undefined, undefined, operation ? `message:${operation}:${m}` : undefined);
        return { m,id };
      });
    });
    const replies = await Promise.all(jobs.map(async ({m,id}) => {
      if (!id) return `${this.name(m)} is waiting on you: answer it in your final words.`;
      const reply = await this.s.steps.dispatch(id);
      return reply ? `${this.name(m)}: ${reply}` : `Queued for ${this.name(m)} in ${talk.id} (${id}). Its reply will appear there.`;
    }));
    return replies.join("\n");
  }
}
