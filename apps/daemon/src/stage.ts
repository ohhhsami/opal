// The stage's state in the daemon: bubbles, canvas cards and open questions. Kept so a reload loses nothing.
import { type Arrangement, type Bubble, Card, type CardContent, newId } from "@egg/schema";
import type { Egg } from "./egg.ts";

type Waiting = { resolve: (answer: string) => void; timer: NodeJS.Timeout; card: string };

export class Stage {
  private asks = new Map<string, Waiting>();
  private egg: Egg;
  constructor(egg: Egg) { this.egg = egg; }

  bubble(who: Bubble["who"], text: string, extra: { hatchling?: string; run?: string } = {}): Bubble {
    const bubble: Bubble = { id: newId("card").replace("card_", "b_"), who, text: text.trim(), at: new Date().toISOString(), ...extra };
    this.egg.db.run("INSERT INTO stage (id, kind, at, json) VALUES (?, 'bubble', ?, ?)", bubble.id, bubble.at, JSON.stringify(bubble));
    this.egg.stream.emit({ type: "bubble", bubble });
    return bubble;
  }

  card(input: unknown, arrangement?: Arrangement): Card {
    const raw = input as Partial<Card>;
    const card = Card.parse({ ...raw, id: raw.id ?? newId("card") });
    this.egg.db.run("INSERT OR REPLACE INTO stage (id, kind, at, json) VALUES (?, 'card', ?, ?)", card.id, new Date().toISOString(), JSON.stringify(card));
    this.egg.stream.emit({ type: "card", card, arrangement });
    return card;
  }

  removeCard(id: string): void {
    this.egg.db.run("DELETE FROM stage WHERE id = ? AND kind = 'card'", id);
    this.egg.stream.emit({ type: "card.remove", id });
  }

  clearCards(): void {
    for (const { id } of this.egg.db.all<{ id: string }>("SELECT id FROM stage WHERE kind = 'card'")) this.removeCard(id);
  }

  snapshot(): { bubbles: Bubble[]; cards: Card[] } {
    const rows = (kind: string, limit: number) => this.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = ? ORDER BY at DESC, rowid DESC LIMIT ?", kind, limit).map((r) => JSON.parse(r.json)).reverse();
    return { bubbles: rows("bubble", 60), cards: rows("card", 60) };
  }

  /** One question with two to five options, as a choice card. Resolves with the chosen option. */
  ask(question: string, options: string[], by?: string, timeoutMs = 15 * 60_000): Promise<string> {
    const askId = newId("card").replace("card_", "ask_");
    const content: CardContent = { question, options, askId };
    const card = this.card({ kind: "choice", content, by });
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.asks.delete(askId); this.removeCard(card.id); resolve(""); }, timeoutMs);
      timer.unref();
      this.asks.set(askId, { resolve, timer, card: card.id });
    });
  }

  answer(askId: string, option: string): boolean {
    const waiting = this.asks.get(askId);
    if (!waiting) return false;
    clearTimeout(waiting.timer);
    this.asks.delete(askId);
    this.removeCard(waiting.card);
    this.bubble("user", option);
    waiting.resolve(option);
    return true;
  }

  /** Abandons open questions, e.g. when a run is stopped. */
  dropAsks(): void { for (const [id, w] of this.asks) { clearTimeout(w.timer); this.removeCard(w.card); w.resolve(""); this.asks.delete(id); } }
}

export function signal(egg: Egg, kind: string, subject: string | null, detail: unknown): void {
  egg.db.run("INSERT INTO signals (at, kind, subject, json) VALUES (?, ?, ?, ?)", new Date().toISOString(), kind, subject, JSON.stringify(detail));
}

export function countUse(egg: Egg, key: string): void {
  egg.db.run("INSERT INTO usage (key, count, last_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1, last_at = excluded.last_at", key, new Date().toISOString());
}
