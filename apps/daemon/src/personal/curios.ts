import { randomUUID } from "node:crypto";
import type { Curio, CurioFeedback, PersonalRow } from "@egg/schema";
import type { Services } from "../services.ts";
import { HttpError } from "../http/router.ts";
import { cachePicture } from "./curio-media.ts";
import { matchingArt, newsFromFeed, products } from "./curio-sources.ts";
import { signature } from "./index.ts";
const DAY = 86400000;
export class Curios {
  private s: Services;
  private again = false;
  private job?: Promise<void>;
  private abort = new AbortController();
  private feeds = new Map<string, { at: number; xml: string }>();
  constructor(s: Services) {
    this.s = s;
  }
  topics() {
    return this.s.egg.db.all<{ topic: string }>("SELECT topic FROM curio_topics ORDER BY topic COLLATE NOCASE").map((t) => t.topic);
  }
  follow(topic: string, on: boolean) {
    topic = topic.trim().replace(/\s+/g, " ");
    const db = this.s.egg.db;
    if (!topic || topic.length > 80) throw new HttpError(400, "Enter a person or topic");
    db.transaction(() => {
      if (on) {
        if (this.topics().length >= 40 && !db.get("SELECT 1 FROM curio_topics WHERE topic=?", topic))
          throw new HttpError(400, "Follow up to 40 topics");
        db.run("INSERT OR IGNORE INTO curio_topics(topic,due) VALUES(?,0)", topic);
        this.save(topic, matchingArt(topic));
      } else db.run("DELETE FROM curio_topics WHERE topic=?", topic);
    });
    this.s.personal.tell();
    if (on) {
      this.again = true;
      void this.refresh();
    }
  }
  private retain(row: PersonalRow) {
    const db = this.s.egg.db,
      c = row.curio!;
    const kept = db.get(
      "SELECT 1 FROM personal_state WHERE key=? AND facet='saved-curio' UNION ALL SELECT 1 FROM curio_feedback WHERE url=? LIMIT 1",
      c.url,
      c.url,
    );
    if (!kept) db.run("DELETE FROM curio_kept WHERE id=?", signature(c.url));
    else if (row.source.kind === "curio")
      db.run("INSERT OR REPLACE INTO curio_kept VALUES(?,?,?,?)", row.source.id, JSON.stringify(c), Date.parse(row.revision), row.context);
  }
  keep(row: PersonalRow, on: boolean) {
    const db = this.s.egg.db;
    db.transaction(() => {
      if (on) this.s.personal.index.remember(row.curio!.url, "saved-curio", "1");
      else db.run("DELETE FROM personal_state WHERE key=? AND facet='saved-curio'", row.curio!.url);
      this.retain(row);
    });
  }
  attachFeedback(rows: PersonalRow[]) {
    const ratings = new Map(
      this.s.egg.db.all<CurioFeedback & { url: string }>("SELECT * FROM curio_feedback").map(({ url, ...value }) => [url, value]),
    );
    for (const row of rows) if (row.curio) row.feedback = ratings.get(row.curio.url);
  }
  rate(row: PersonalRow, rating: "like" | "dislike" | "note" | "clear", remark: string, expected: string) {
    if (rating === "note" && !remark.trim()) throw new HttpError(400, "Write a note first.");
    const db = this.s.egg.db,
      url = row.curio!.url;
    db.transaction(() => {
      const current = db.get<{ revision: string }>("SELECT revision FROM curio_feedback WHERE url=?", url);
      if ((current?.revision ?? "") !== expected) throw new HttpError(409, "Feedback changed. Open it again.");
      if (rating === "clear") db.run("DELETE FROM curio_feedback WHERE url=?", url);
      else db.run("INSERT OR REPLACE INTO curio_feedback VALUES(?,?,?,?)", url, rating, remark.trim(), randomUUID());
      this.retain(row);
    });
  }
  private save(topic: string, items: Curio[]) {
    for (const c of items)
      this.s.egg.db.run(
        "INSERT OR REPLACE INTO curio_finds(topic,id,json,checked) VALUES(?,?,?,?)",
        topic,
        signature(c.url),
        JSON.stringify(c),
        Date.now(),
      );
  }
  refresh() {
    return (this.job ??= this.drain()
      .catch(() => undefined)
      .finally(() => {
        this.job = undefined;
      }));
  }
  private async drain() {
    do {
      this.again = false;
      await this.check();
    } while (this.again && !this.abort.signal.aborted);
  }
  async stop() {
    this.abort.abort();
    await this.job;
  }
  private async check() {
    const db = this.s.egg.db;
    const read = async (url: string) => {
      const r = await this.s.fetcher(url, { redirect: "error", signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(10000)]) });
      if (!r.ok) throw new Error(String(r.status));
      return r;
    };
    for (const { topic } of db.all<{ topic: string }>("SELECT topic FROM curio_topics WHERE due<=? ORDER BY due LIMIT 4", Date.now())) {
      if (this.abort.signal.aborted) return;
      const stories = async () => {
        const feeds = await Promise.allSettled(
          ["uk/culture", "uk/technology", "world"].map(async (section) => {
            const last = this.feeds.get(section);
            if (last && Date.now() - last.at < 3600000) return last.xml;
            try {
              const xml = await (await read("https://www.theguardian.com/" + section + "/rss")).text();
              if (!xml.includes("<rss")) throw new Error("Missing news feed");
              this.feeds.set(section, { at: Date.now(), xml });
              return xml;
            } catch (e) {
              if (last) return last.xml;
              throw e;
            }
          }),
        );
        const xml = feeds.flatMap((f) => (f.status === "fulfilled" ? [f.value] : []));
        if (!xml.length) throw new Error("News unavailable");
        return newsFromFeed(xml.join("\n"), topic);
      };
      const withPictures = async (source: Promise<Curio[]>) => {
        const items = await source;
        const results = await Promise.allSettled(items.map((item) => cachePicture(db, read, item)));
        const pictured = results.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
        if (items.length && !pictured.length) throw new Error("Source pictures unavailable");
        return pictured;
      };
      const sources = await Promise.allSettled([withPictures(products(read, topic)), withPictures(stories())]);
      if (this.abort.signal.aborted || !db.get("SELECT 1 FROM curio_topics WHERE topic=?", topic)) continue;
      db.transaction(() => {
        for (const [i, result] of sources.entries())
          if (result.status === "fulfilled") {
            db.run("DELETE FROM curio_finds WHERE topic=? AND json_extract(json,'$.kind')=?", topic, i === 0 ? "product" : "story");
            this.save(topic, result.value);
          }
        db.run(
          "UPDATE curio_topics SET due=? WHERE topic=?",
          Date.now() + (sources.every((r) => r.status === "fulfilled") ? 6 * 3600000 : 15 * 60000),
          topic,
        );
      });
      this.s.personal.tell();
    }
    db.run(
      "DELETE FROM curio_media WHERE NOT EXISTS (SELECT 1 FROM curio_library WHERE json_extract(json,'$.image')='/api/personal/curio-image/'||curio_media.id)",
    );
  }
  rows(): PersonalRow[] {
    const rows = this.s.egg.db.all<{
      id: string;
      topic: string;
      json: string;
      checked: number;
    }>(`SELECT f.* FROM curio_library f WHERE NOT EXISTS
   (SELECT 1 FROM personal_state s WHERE s.key='curio:'||f.id AND facet='hidden') ORDER BY checked DESC,topic,id`);
    const groups = new Map<string, PersonalRow>();
    for (const f of rows) {
      if (groups.has(f.id)) continue;
      const c = JSON.parse(f.json) as Curio;
      if (Date.now() - f.checked > DAY) {
        delete c.price;
        delete c.currency;
      }
      const source = { kind: "curio" as const, id: f.id };
      groups.set(f.id, {
        kind: "curios",
        key: "curio:" + f.id,
        title: c.title,
        context: f.topic,
        source,
        evidence: [source],
        revision: new Date(f.checked).toISOString(),
        curio: c,
      });
    }
    return [...groups.values()];
  }
}
