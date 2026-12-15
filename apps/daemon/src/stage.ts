// The stage's state in the daemon: bubbles, canvas cards and open questions. Kept so a reload loses nothing.
import { type Arrangement, BoardItem, type Bubble, type BubbleAttachment, type ChatSource, type DailyHandoff, Card, type CardContent, InkStroke, newId, stripEmoji, type ThreadInfo } from "@egg/schema";
import { handoffFor, handoffSummary } from "./memory/store.ts";
import type { Egg } from "./egg.ts";

/** A turn heard twice: two windows listening at once each send it, each in its own transcription. */
const ECHO_MS = 8000;
const wordSet = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean));
/** Most of the same words. Short turns ("yes") are never taken for one another. */
export function sameTurn(a: string, b: string): boolean {
  const x = wordSet(a), y = wordSet(b);
  if (x.size < 4 || y.size < 4) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) >= 0.75;
}

type Waiting = { thread: string; resolve: (answer: string) => void; timer: NodeJS.Timeout; card: string; run?: string };

export class Stage {
  private asks = new Map<string, Waiting>();
  private egg: Egg;
  constructor(egg: Egg) {
    this.egg = egg;
    const db = egg.db;
    // Older eggs had one endless conversation. It becomes their first thread, and keeps its agent session.
    if (!db.all<{ name: string }>("PRAGMA table_info(stage)").some((c) => c.name === "thread")) db.run("ALTER TABLE stage ADD COLUMN thread TEXT");
    db.exec("CREATE INDEX IF NOT EXISTS stage_owner_time ON stage(at) WHERE kind='bubble' AND json_extract(json,'$.who')='user'; CREATE INDEX IF NOT EXISTS stage_thread_kind ON stage(thread,kind,at)");
    const current = this.thread;
    db.run("UPDATE stage SET thread = ? WHERE thread IS NULL", current);
    const old = db.meta("session:h_first");
    if (old && !db.meta(`session:h_first:${current}`) && this.threads().length === 1) db.setMeta(`session:h_first:${current}`, old);
    // A helper's conversation was first kept as `with:<hatchling>`. It is a talk now.
    for (const { thread } of db.all<{ thread: string }>("SELECT DISTINCT thread FROM stage WHERE thread LIKE 'with:%'")) {
      const h = thread.slice(5);
      db.run("UPDATE stage SET thread = ?, json = json_remove(json_set(json, '$.talk', ?), '$.with') WHERE thread = ?", `w.${h}`, `w.${h}`, thread);
      db.run("INSERT OR IGNORE INTO talks (id, kind, members, user, created_at) VALUES (?, 'helper', ?, 1, ?)", `w.${h}`, JSON.stringify([h]), new Date().toISOString());
    }
  }

  /** The conversation that everything said and drawn now belongs to. */
  get thread(): string { return this.egg.db.meta("thread:current") ?? this.createThread(); }

  createThread(title: string | null = null): string {
    const id = newId("card").replace("card_", "t_");
    this.egg.db.run("INSERT INTO threads (id, title, created_at) VALUES (?, ?, ?)", id, title, new Date().toISOString());
    this.egg.db.setMeta("thread:current", id);
    return id;
  }

  /** Every conversation, newest first. One with no name is called by the first thing the user said in it. */
  threads(): ThreadInfo[] {
    const rows = this.egg.db.all<{ id: string; title: string | null; created_at: string; last: string | null; bubbles: number; cards: number }>(
      `SELECT t.id, t.title, t.created_at,
        (SELECT MAX(at) FROM stage s WHERE s.thread = t.id) AS last,
        (SELECT COUNT(*) FROM stage s WHERE s.thread = t.id AND s.kind = 'bubble') AS bubbles,
        (SELECT COUNT(*) FROM stage s WHERE s.thread = t.id AND s.kind = 'card') AS cards
       FROM threads t ORDER BY COALESCE(last, t.created_at) DESC, t.rowid DESC`);
    return rows.map((r) => {
      const first = r.title ? null : this.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE thread = ? AND kind = 'bubble' ORDER BY at, rowid LIMIT 6", r.id).map((x) => JSON.parse(x.json) as Bubble).find((x) => x.who === "user" && x.text);
      const title = r.title ?? first?.text ?? "";
      return { id: r.id, title: title.length > 48 ? `${title.slice(0, 47)}…` : title, at: r.last ?? r.created_at, bubbles: r.bubbles, cards: r.cards };
    });
  }

  private switched(id: string, leaving = this.thread): ThreadInfo[] {
    this.dropOffers(leaving);
    this.egg.db.setMeta("thread:current", id);
    this.egg.stream.emit({ type: "thread", id });
    return this.threads();
  }

  /** Starts a fresh conversation with an empty canvas. An empty one is reused rather than piling up. */
  newThread(): ThreadInfo[] {
    const now = this.threads().find((t) => t.id === this.thread);
    return now && now.bubbles + now.cards === 0 && !handoffSummary(this.egg.db, now.id) ? this.threads() : this.switched(this.createThread(), now?.id);
  }

  openThread(id: string): ThreadInfo[] {
    if (!this.egg.db.get("SELECT 1 AS x FROM threads WHERE id = ?", id)) throw new Error("There is no such conversation");
    return id === this.thread ? this.threads() : this.switched(id);
  }

  removeThread(id: string): ThreadInfo[] {
    for (const [askId, w] of this.asks) if (w.thread === id) this.abandon(askId, w);
    for (const card of this.egg.db.all<{id: string; ask: string}>(`SELECT id, json_extract(json,'$.content.askId') AS ask FROM stage
      WHERE kind='card' AND thread=? AND json_extract(json,'$.content.askId') IS NOT NULL`, id)) {
      this.closed(card.ask);
      this.removeCard(card.id);
    }
    this.egg.db.run("DELETE FROM stage WHERE thread = ?", id);
    this.egg.db.run("DELETE FROM threads WHERE id = ?", id);
    if (id !== this.thread) return this.threads();
    return this.switched(this.threads()[0]?.id ?? this.createThread(), id);
  }

  /** Where a helper's words go when they belong to no other talk: its own conversation with the user. Set by the talks. */
  helperTalk: (hatchling: string) => string = (h) => `w.${h}`;

  /** Read dialogue before applying the history limit, so a burst of updates cannot displace a human turn. */
  dialogue(thread: string, limit = -1, speaker?: Bubble["who"]): Bubble[] {
    const who = speaker ? "AND json_extract(json, '$.who') = ?" : "";
    return this.egg.db.all<{ json: string }>(`SELECT json FROM stage WHERE kind = 'bubble' AND thread = ?
      AND COALESCE(json_extract(json, '$.source'), 'chat') = 'chat' AND json_extract(json, '$.mark') IS NULL
      ${who} ORDER BY at DESC, rowid DESC LIMIT ?`, thread, ...(speaker ? [speaker] : []), limit)
      .map(r => JSON.parse(r.json) as Bubble).reverse();
  }

  history(thread: string, limit = 80): Bubble[] {
    // Select each source group before combining them in the original display order.
    // Recover older delegated replies already stored as task updates. Keep each in its own conversation.
    const linked = new Set(this.egg.db.all<{ run: string }>(`SELECT w.run FROM work_steps w JOIN requests q ON q.id=w.id
      WHERE q.thread=? AND w.parent IS NOT NULL AND json_extract(w.input, '$.source')='chat'`, thread).map(row => row.run));
    const group = (operator: "=" | "!=") => `SELECT json, at, rowid AS position FROM stage
      WHERE kind = 'bubble' AND thread = ? AND COALESCE(json_extract(json, '$.source'), 'chat') ${operator} 'chat'
      ORDER BY at DESC, rowid DESC LIMIT ?`;
    return this.egg.db.all<{ json: string }>(`SELECT * FROM (${group("=")})
      UNION ALL SELECT * FROM (${group("!=")}) ORDER BY at, position`, thread, limit, thread, limit)
      .map(r => {
        const bubble = JSON.parse(r.json) as Bubble;
        if (bubble.source === "task" && bubble.who === "hatchling" && bubble.run && linked.has(bubble.run)) bubble.requestedReply = true;
        return bubble;
      });
  }

  /** The user's bubble of a moment ago that says nearly the same as `text`, when this is that turn heard again. */
  echo(text: string, talk?: string, voiceTurn?: string): Bubble | undefined {
    const since = new Date(Date.now() - ECHO_MS).toISOString();
    return this.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = 'bubble' AND thread = ? AND at >= ? ORDER BY at DESC LIMIT 6", talk ?? this.thread, since)
      .map((r) => JSON.parse(r.json) as Bubble).find((b) => (!b.source || b.source === "chat") && b.who === "user" && (!voiceTurn || !b.voiceTurn || b.voiceTurn === voiceTurn) && sameTurn(b.text, text));
  }

  liveSource: (id: string) => ChatSource | undefined = () => undefined;

  bubble(who: Bubble["who"], text: string, given: { setupGuide?: Bubble["setupGuide"]; requestedReply?: boolean; personalOriginal?: Bubble["personalOriginal"]; personalView?: Bubble["personalView"]; receipt?: Bubble["receipt"]; source?: ChatSource; thread?: string; voiceTurn?: string; hatchling?: string; talk?: string; run?: string; topic?: string; here?: boolean; mark?: Bubble["mark"]; attachments?: BubbleAttachment[]; channel?: Bubble["channel"] } = {}): Bubble {
    // `here`: a helper's words about work handed to it stay in the owner's conversation.
    const { here, thread, ...extra } = given;
    const again = (!extra.source || extra.source === "chat") && who === "user" && !extra.mark && !extra.attachments?.length && !extra.channel ? this.echo(text, extra.talk ?? thread, extra.voiceTurn) : undefined;
    if (again) return again;
    // A bubble in a talk stays there. A helper's words with no talk named go to its own conversation, never a thread.
    const talk = extra.talk ?? (who === "hatchling" && extra.hatchling && extra.hatchling !== "h_first" && !here ? this.helperTalk(extra.hatchling) : undefined);
    // What a hatchling says never carries emoji. What the user says is theirs.
    const voiceTurn = extra.voiceTurn ?? (extra.run && this.egg.db.meta(`voice:run:${extra.run}`));
    const spoken = who === "user" && voiceTurn && this.egg.db.meta(`voice:heard:${voiceTurn}`);
    const source = extra.source ?? (extra.run ? this.liveSource(extra.run) ?? this.egg.db.get<{ source: ChatSource }>("SELECT source FROM runs WHERE id = ?", extra.run)?.source : undefined) ?? "chat";
    // A delegated reply remains visible in its original chat after a newer turn takes the floor.
    const requestedReply = (source === "chat" || source === "task") && who === "hatchling" && extra.run && this.egg.db.get(
      "SELECT 1 FROM work_steps WHERE run=? AND parent IS NOT NULL AND json_extract(input, '$.source')='chat'", extra.run);
    const bubble: Bubble = { source, ...(requestedReply ? { requestedReply: true } : {}), ...(spoken ? { spokenReply: JSON.parse(spoken) } : {}), ...(voiceTurn ? { voiceTurn } : {}), id: newId("card").replace("card_", "b_"), who, text: who === "hatchling" ? stripEmoji(text) : text.trim(), at: new Date().toISOString(), ...extra, ...(talk ? { talk } : {}) };
    this.egg.db.run("INSERT INTO stage (id, kind, at, json, thread) VALUES (?, 'bubble', ?, ?, ?)", bubble.id, bubble.at, JSON.stringify(bubble), talk ?? thread ?? this.thread);
    if (talk || !thread || thread === this.thread) this.egg.stream.emit({ type: "bubble", bubble });
    // A helper's words about work handed to it are in its own conversation too, under the work's name, so that
    // conversation holds everything it did and turning to the helper opens what it said (plan/17-conversation.md).
    if (here && !talk && who === "hatchling" && extra.hatchling && extra.hatchling !== "h_first") {
      const own = this.helperTalk(extra.hatchling);
      const copy: Bubble = { ...bubble, id: newId("card").replace("card_", "b_"), talk: own };
      this.egg.db.run("INSERT INTO stage (id, kind, at, json, thread) VALUES (?, 'bubble', ?, ?, ?)", copy.id, copy.at, JSON.stringify(copy), own);
      this.egg.stream.emit({ type: "bubble", bubble: copy });
    }
    return bubble;
  }

  /** Marks the place where an agent replaced the earlier part of this conversation with a summary. */
  compacted(hatchling: string, talk?: string, run?: string): Bubble { return this.bubble("hatchling", "", { hatchling, talk, run, mark: "compacted" }); }

  /** Puts a card on the canvas, or changes one. A changed card keeps its place in order: it is not new. */
  card(input: unknown, arrangement?: Arrangement, deliveryThread?: string): Card {
    const raw = input as Partial<Card>;
    const card = Card.parse({ ...raw, id: raw.id ?? newId("card") });
    this.egg.db.run("INSERT INTO stage (id, kind, at, json, thread) VALUES (?, 'card', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json", card.id, new Date().toISOString(), JSON.stringify(card), deliveryThread ?? this.thread);
    if (!deliveryThread || deliveryThread === this.thread) this.egg.stream.emit({ type: "card", card, arrangement, deliveryThread });
    return card;
  }

  removeCard(id: string): void {
    this.egg.db.run("DELETE FROM stage WHERE id = ? AND kind = 'card'", id);
    this.egg.stream.emit({ type: "card.remove", id });
  }

  /** Clears the canvas: its cards and everything drawn on it. */
  clearCards(): void {
    // Clearing drawings and results cannot answer a live or saved question.
    for (const { id } of this.egg.db.all<{ id: string }>(`SELECT id FROM stage WHERE kind = 'card' AND thread = ?
      AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'ask:' || json_extract(stage.json,'$.content.askId'))`, this.thread)) this.removeCard(id);
    this.removeInk(this.egg.db.all<{ id: string }>("SELECT id FROM stage WHERE kind = 'ink' AND thread = ?", this.thread).map((r) => r.id));
    this.removeItems(this.egg.db.all<{ id: string }>("SELECT id FROM stage WHERE kind = 'item' AND thread = ?", this.thread).map((r) => r.id));
  }

  /** A line the owner drew on the canvas. */
  ink(input: unknown): InkStroke {
    const raw = input as Partial<InkStroke>;
    const stroke = InkStroke.parse({ ...raw, id: raw.id ?? newId("card").replace("card_", "ink_"), points: (raw.points ?? []).map((n) => Math.round(Number(n) * 10) / 10) });
    this.egg.db.run("INSERT INTO stage (id, kind, at, json, thread) VALUES (?, 'ink', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json", stroke.id, new Date().toISOString(), JSON.stringify(stroke), this.thread);
    this.egg.stream.emit({ type: "ink", stroke });
    return stroke;
  }

  /** Something else the owner put on the canvas by hand: words, a shape, a section, a table, a badge, a sticker. */
  item(input: unknown): BoardItem {
    const item = BoardItem.parse(input);
    this.egg.db.run("INSERT INTO stage (id, kind, at, json, thread) VALUES (?, 'item', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json", item.id, new Date().toISOString(), JSON.stringify(item), this.thread);
    this.egg.stream.emit({ type: "item", item });
    return item;
  }

  removeItems(ids: string[]): void {
    if (!ids.length) return;
    for (const id of ids) this.egg.db.run("DELETE FROM stage WHERE id = ? AND kind = 'item'", id);
    this.egg.stream.emit({ type: "item.remove", ids });
  }

  removeInk(ids: string[]): void {
    if (!ids.length) return;
    for (const id of ids) this.egg.db.run("DELETE FROM stage WHERE id = ? AND kind = 'ink'", id);
    this.egg.stream.emit({ type: "ink.remove", ids });
  }

  /** The current conversation: what was said, what is on its canvas, and the other conversations there are. */
  snapshot(): { handoff?: DailyHandoff; thread: string; threads: ThreadInfo[]; bubbles: Bubble[]; cards: Card[]; otherQuestions: Card[]; ink: InkStroke[]; items: BoardItem[] } {
    const thread = this.thread;
    const rows = (kind: string, limit: number) => this.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = ? AND thread = ? ORDER BY at DESC, rowid DESC LIMIT ?", kind, thread, limit).map((r) => JSON.parse(r.json)).reverse();
    const cards = rows("card", 60) as Card[];
    // A handoff can still point to an older card after more cards have landed on its board.
    const linked = this.egg.db.all<{ json: string }>("SELECT DISTINCT s.json FROM daily_handoffs h, json_each(h.cards) link JOIN stage s ON s.id=link.value WHERE s.kind='card' AND s.thread=?", thread);
    for (const row of linked) { const card = JSON.parse(row.json) as Card; if (!cards.some(c => c.id === card.id)) cards.unshift(card); }
    // An unanswered question outlives the canvas window and a change of conversation.
    const otherQuestions = this.egg.db.all<{json: string}>(`SELECT s.json FROM stage s
      JOIN meta m ON m.key = 'ask:' || json_extract(s.json, '$.content.askId') WHERE s.kind='card' ORDER BY s.at`)
      .map(row => JSON.parse(row.json) as Card).filter(q => !cards.some(c => c.id === q.id));
    return { otherQuestions, thread, handoff: handoffFor(this.egg.db, thread), threads: this.threads(), bubbles: this.history(thread), cards, ink: rows("ink", 1500), items: rows("item", 600) };
  }

  /** One question with two to five options, as a choice card. Resolves with the chosen options, or the owner's own words. */
  ask(question: string, options: string[], by?: string, timeoutMs = 15 * 60_000, run?: string, several = false, thread = this.thread): Promise<string> {
    const askId = newId("card").replace("card_", "ask_");
    const content: CardContent = { question, options, askId, ...(several ? { several: true } : {}) };
    const card = this.card({ kind: "choice", content, by }, undefined, thread);
    if (thread !== this.thread) this.egg.stream.emit({ type: "card", card, deliveryThread: thread });
    const turn = run && this.egg.db.meta(`voice:run:${run}`);
    if (turn && run && this.liveSource(run) === "chat") this.egg.stream.emit({ type: "voice.question", turn, question });
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.asks.delete(askId); this.closed(askId); this.removeCard(card.id); resolve(""); }, timeoutMs);
      timer.unref();
      this.asks.set(askId, { thread, resolve, timer, card: card.id, run });
      // The run that asks is kept with the question: after a restart nothing else says what it was for.
      this.egg.db.setMeta(`ask:${askId}`, run ?? "");
    });
  }

  private closed(askId: string): void { this.egg.db.run("DELETE FROM meta WHERE key = ?", `ask:${askId}`); }

  /** What happens to an answer that comes after whoever asked stopped waiting: set by the services, which hand it on. */
  onLate: (late: { thread: string; by: string; question: string; answer: string; run?: string }) => void = () => undefined;

  /**
   * A question is kept across a restart, and whoever waited on it is not. Its answer is handed to its hatchling
   * all the same: a card that can be pressed is never one that does nothing.
   */
  private late(askId: string, answer: string): boolean {
    const row = this.egg.db.get<{ id: string; json: string; thread: string }>("SELECT id, json, thread FROM stage WHERE kind = 'card' AND json_extract(json, '$.content.askId') = ?", askId);
    if (!row) return false;
    const card = JSON.parse(row.json) as Card;
    const run = this.egg.db.meta(`ask:${askId}`);
    this.closed(askId);
    this.removeCard(row.id);
    this.onLate({ thread: row.thread, by: card.by ?? "h_first", question: card.content.question ?? "", answer, ...(run ? { run } : {}) });
    return true;
  }

  /** What happens when an offer is taken: set by the services, which start the work. */
  onOffer: (hatchling: string, task: string, run?: string) => void = () => undefined;

  /**
   * An offer: a choice card that waits for nobody. Each option but the last carries the task it starts.
   * It outlives the run that made it, and a restart, until it is answered or the thread changes.
   * `several`: more than one may be taken at once. Words the owner types instead become the task.
   */
  offer(question: string, choices: { label: string; task: string }[], by: string, several = false, run?: string, decline?: string): string {
    const askId = newId("card").replace("card_", "ask_");
    const labels = choices.map(c => c.label);
    const pass = !several && decline?.trim() && !labels.includes(decline.trim()) ? decline.trim() : NOT_NOW;
    const options = [...labels, pass];
    const card = this.card({ kind: "choice", content: { question, options, askId, doer: by, ...(several && choices.length > 1 ? { several: true } : {}) }, by });
    this.egg.db.setMeta(`offer:${askId}`, JSON.stringify({ by, run, question, pass, card: card.id, thread: this.thread, tasks: Object.fromEntries(choices.map((c) => [c.label, c.task])) }));
    return askId;
  }

  private takeOffer(askId: string, picks: string[]): boolean {
    const raw = this.egg.db.meta(`offer:${askId}`);
    if (!raw) return false;
    const o = JSON.parse(raw) as { by: string; run?: string; card: string; question?: string; pass?: string; tasks: Record<string, string> };
    if (o.run) {
      const key = `offer-answers:${o.run}`;
      const question = o.question ?? this.egg.db.get<{ question: string }>("SELECT json_extract(json, '$.content.question') AS question FROM stage WHERE id = ?", o.card)?.question;
      if (question) {
        const answers = JSON.parse(this.egg.db.meta(key) ?? "[]") as { question: string; picks: string[] }[];
        this.egg.db.setMeta(key, JSON.stringify([...answers, { question, picks }]));
      }
    }
    this.egg.db.run("DELETE FROM meta WHERE key = ?", `offer:${askId}`);
    this.removeCard(o.card);
    this.bubble("user", picks.join(", "), { source: "approval" });
    // Every option taken goes in one turn; words of the owner's own are a task as they are.
    const tasks = picks.filter((p) => p !== (o.pass ?? NOT_NOW)).map((p) => o.tasks[p] ?? p);
    if (tasks.length) this.onOffer(o.by, tasks.join("\n\n"), o.run);
    return true;
  }

  /** The offers still open, each with when it was made. */
  offers(): { askId: string; by: string; thread: string; question: string; options: string[]; at: string }[] {
    return this.egg.db.all<{ key: string; value: string }>("SELECT key, value FROM meta WHERE key LIKE 'offer:%'").flatMap((r) => {
      const o = JSON.parse(r.value) as { by: string; card: string; thread: string; tasks: Record<string, string> };
      const row = this.egg.db.get<{ at: string; json: string }>("SELECT at, json FROM stage WHERE id = ? AND kind = 'card'", o.card);
      return row ? [{ askId: r.key.slice("offer:".length), by: o.by, thread: o.thread, question: (JSON.parse(row.json) as Card).content.question ?? "", options: Object.keys(o.tasks), at: row.at }] : [];
    });
  }

  /** Takes one offer back, unanswered. */
  dropOffer(askId: string): void {
    const raw = this.egg.db.meta(`offer:${askId}`);
    if (!raw) return;
    this.egg.db.run("DELETE FROM meta WHERE key = ?", `offer:${askId}`);
    this.removeCard((JSON.parse(raw) as { card: string }).card);
  }

  /** What was said after a moment, in these conversations, oldest first. */
  since(at: string, threads: string[]): Bubble[] {
    const marks = threads.map(() => "?").join(", ");
    return this.egg.db.all<{ json: string }>(`SELECT json FROM stage WHERE kind = 'bubble' AND at > ? AND thread IN (${marks}) ORDER BY at, rowid`, at, ...threads).map((r) => JSON.parse(r.json) as Bubble)
      // A helper's words about handed work are in the thread and in its own conversation: read once.
      .filter((b, i, all) => b.text && !b.mark && all.findIndex((x) => x.at === b.at && x.text === b.text && x.hatchling === b.hatchling) === i);
  }

  private dropOffers(thread: string): void {
    for (const r of this.egg.db.all<{ key: string; value: string }>("SELECT key, value FROM meta WHERE key LIKE 'offer:%'")) {
      const offer = JSON.parse(r.value) as { thread: string; card: string };
      if (offer.thread !== thread) continue;
      this.egg.db.run("DELETE FROM meta WHERE key = ?", r.key);
      this.removeCard(offer.card);
    }
  }

  /** An answer to a choice card: one option, several, or the owner's own words among them. */
  answer(askId: string, option: string | string[]): boolean {
    const picks = [...new Set((Array.isArray(option) ? option : [option]).map((p) => String(p).trim()).filter(Boolean))];
    if (!picks.length) return false;
    const waiting = this.asks.get(askId);
    if (!waiting) return this.takeOffer(askId, picks) || this.late(askId, picks.join(", "));
    clearTimeout(waiting.timer);
    this.asks.delete(askId);
    this.closed(askId);
    this.removeCard(waiting.card);
    const said = picks.join(", ");
    const talk = waiting.thread.startsWith("w.") || waiting.thread.startsWith("talk_") ? waiting.thread : undefined;
    this.bubble("user", said, { source: "approval", thread: waiting.thread, talk });
    waiting.resolve(said);
    return true;
  }

  /** The question a run waits on, if any. */
  askOf(run: string): { askId: string; question: string; options: string[]; several?: boolean } | undefined {
    const found = [...this.asks].find(([, w]) => w.run === run);
    if (!found) return undefined;
    const row = this.egg.db.get<{ json: string }>("SELECT json FROM stage WHERE id = ? AND kind = 'card'", found[1].card);
    const content = row ? (JSON.parse(row.json) as Card).content : undefined;
    return content?.question ? { askId: found[0], question: content.question, options: content.options ?? [], ...(content.several ? { several: true } : {}) } : undefined;
  }

  /** Answers a run's open question with the user's own words, already shown in the thread. False if it has none. */
  answerRun(run: string, words: string): boolean {
    const found = [...this.asks].find(([, w]) => w.run === run);
    if (!found) return false;
    const [id, w] = found;
    clearTimeout(w.timer);
    this.asks.delete(id);
    this.closed(id);
    this.removeCard(w.card);
    w.resolve(words.trim());
    return true;
  }

  /** Leave the card and its run on disk so the owner can answer after a shutdown. */
  suspendAsks(): void {
    for (const w of this.asks.values()) { clearTimeout(w.timer); w.resolve(""); }
    this.asks.clear();
  }

  private abandon(id: string, w: Waiting): void {
    clearTimeout(w.timer);
    this.closed(id);
    this.removeCard(w.card);
    w.resolve("");
    this.asks.delete(id);
  }

  dropAsks(run?: string): void {
    for (const [id, w] of this.asks) if (!run || w.run === run) this.abandon(id, w);
  }
}

const NOT_NOW = "Not now";

export function signal(egg: Egg, kind: string, subject: string | null, detail: unknown): void {
  egg.db.run("INSERT INTO signals (at, kind, subject, json) VALUES (?, ?, ?, ?)", new Date().toISOString(), kind, subject, JSON.stringify(detail));
}

export function countUse(egg: Egg, key: string): void {
  egg.db.run("INSERT INTO usage (key, count, last_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1, last_at = excluded.last_at", key, new Date().toISOString());
}
