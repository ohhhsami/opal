// Pins: pages, and single records opened as a page, kept at the top of the rail. The owner pins as many as they like. Hatchlings share a few places,
// and the first hatchling looks once a day at whether any page has earned one: something on it is due soon, or
// the owner opens it often. A pin is how the app is used, not what it is, so it lives beside the data.
import { type Hatchling, iso, MAX_HATCHLING_PINS, type Page, type Pin, PIN_REST_DAYS, stripEmoji } from "@egg/schema";
import { labeller } from "./data/query.ts";
import { getRecord } from "./data/records.ts";
import type { Services } from "./services.ts";

type Row = { page: string; by: string; why: string | null; until: string | null; at: string; off: number };

const DAY_MS = 24 * 3600_000;
/** How far back "opens it often" looks. */
const VISIT_DAYS = 14;
const LOOKED = "pins:looked";

export const PIN_LOOK = `Routine "Pins": look at what is pinned to the rail, and change it only if something has earned it.
Pin a page, or one record the user keeps coming back to, with the pin tool when something on it is due or happening in the next few days (check with query; give "until"), or when the user opens it far more often than the rest. Unpin a hatchling's pin that no longer earns its place. The user's own pins are never yours to touch.
Most days nothing changes: then do nothing. Change nothing else, place no card, ask nothing, offer nothing. Finish with one short sentence.`;

export class Pins {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  private get db() { return this.s.egg.db; }
  private rows(): Row[] { return this.db.all<Row>("SELECT page, by, why, until, at, off FROM pins ORDER BY at"); }
  /** What a pin points at: a page, or one record, which opens as a page. Nothing when it is gone. */
  private target(id: string): { id: string; title: string; module?: string } | undefined {
    const def = this.s.egg.definition;
    const p = def.pages[id];
    if (p) return p.kind === "record" ? undefined : { id, title: p.title, module: this.moduleOf(p) };
    if (!id.startsWith("r_")) return undefined;
    const r = getRecord(this.db, id);
    const c = r && !r.deletedAt ? def.collections[r.collection] : undefined;
    return c ? { id, title: labeller(this.db, def)(id), module: c.module } : undefined;
  }
  private page(id: string) { return this.target(id); }
  private changed(): void { this.s.egg.stream.emit({ type: "pins", pins: this.list() }); }

  /** The module a page is in: its own, or the nearest one above it. */
  private moduleOf(page: Page): string | undefined {
    const pages = this.s.egg.definition.pages;
    for (let x: Page | undefined = page, i = 0; x && i < 20; x = x.parent ? pages[x.parent] : undefined, i++) if (x.module) return x.module;
    return undefined;
  }

  /** What the rail shows: the owner's pins first, then the hatchlings'. A pin past its day, or of something that is gone, is not shown. */
  list(now = new Date()): Pin[] {
    const today = iso(now);
    const live = this.rows().filter((r) => !r.off && this.page(r.page) && (r.by === "user" || !r.until || r.until >= today));
    const pin = (r: Row): Pin => ({ page: r.page, by: r.by, at: r.at, ...(r.why ? { why: r.why } : {}), ...(r.until ? { until: r.until } : {}) });
    return [...live.filter((r) => r.by === "user"), ...live.filter((r) => r.by !== "user")].map(pin);
  }

  /** The owner pins or unpins. Taking a hatchling's pin off is remembered, so no hatchling puts it straight back. */
  set(page: string, on: boolean): Pin[] {
    const at = new Date().toISOString();
    const was = this.rows().find((r) => r.page === page);
    if (on) {
      if (!this.page(page)) throw new Error("There is nothing like that to pin");
      this.db.run("INSERT INTO pins (page, by, at) VALUES (?, 'user', ?) ON CONFLICT(page) DO UPDATE SET by = 'user', why = NULL, until = NULL, at = excluded.at, off = 0", page, at);
    } else if (was && was.by !== "user" && !was.off) this.db.run("UPDATE pins SET off = 1, at = ? WHERE page = ?", at, page);
    else if (was?.by === "user") this.db.run("DELETE FROM pins WHERE page = ?", page);
    this.changed();
    return this.list();
  }

  /** A hatchling pins or unpins. Returns what to tell it. Nothing here can touch a pin of the owner's. */
  fromHatchling(h: Hatchling, a: { page: string; remove?: boolean; why?: string; until?: string }, now = new Date()): string {
    const page = this.page(a.page);
    if (!page) return "Nothing to pin there. Pass a page's id from the map, or one record's id (r_…).";
    if (h.module && page.module !== h.module) return "Not yours: you may only pin pages and records of your own module.";
    const today = iso(now);
    const was = this.rows().find((r) => r.page === page.id);
    const live = !!was && !was.off && (was.by === "user" || !was.until || was.until >= today);
    if (a.remove) {
      if (!live) return "It is not pinned.";
      if (was!.by === "user") return "That pin is the user's. Only they remove it.";
      this.db.run("DELETE FROM pins WHERE page = ?", page.id);
      this.changed();
      return "Unpinned.";
    }
    if (live && was!.by === "user") return "The user already pinned it.";
    if (was?.off && now.getTime() - new Date(was.at).getTime() < PIN_REST_DAYS * DAY_MS) return "The user took that pin off. Leave it unpinned.";
    if (a.until !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(a.until) || a.until < today)) return `"until" is a day from today on, as YYYY-MM-DD. Today is ${today}.`;
    const held = this.list(now).filter((p) => p.by !== "user" && p.page !== page.id);
    if (held.length >= MAX_HATCHLING_PINS) {
      return `Not pinned: hatchlings hold ${MAX_HATCHLING_PINS} pins at most, and all are taken: ${held.map((p) => `${p.page}${p.why ? ` (${p.why})` : ""}`).join(", ")}. Unpin one that matters less first, or leave things as they are.`;
    }
    const why = stripEmoji(a.why ?? "").trim().slice(0, 60) || null;
    this.db.run("INSERT INTO pins (page, by, why, until, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(page) DO UPDATE SET by = excluded.by, why = excluded.why, until = excluded.until, at = excluded.at, off = 0",
      page.id, h.id, why, a.until ?? null, now.toISOString());
    this.changed();
    return `Pinned. Hatchlings now hold ${held.length + 1} of ${MAX_HATCHLING_PINS}.`;
  }

  /** The owner opened a page or a record. */
  visit(page: string, now = new Date()): void {
    if (!this.page(page)) return;
    this.db.run("INSERT INTO visits (page, day, count) VALUES (?, ?, 1) ON CONFLICT(page, day) DO UPDATE SET count = count + 1", page, iso(now));
  }

  /** How often each page was opened lately, most first. */
  visits(now = new Date()): { page: string; count: number }[] {
    const since = iso(new Date(now.getTime() - VISIT_DAYS * DAY_MS));
    return this.db.all<{ page: string; count: number }>("SELECT page, SUM(count) AS count FROM visits WHERE day >= ? GROUP BY page ORDER BY count DESC LIMIT 12", since).filter((v) => this.page(v.page));
  }

  /** What the hatchling is told when it looks: what is pinned, by whom, and what the owner opens. */
  notes(now = new Date()): string {
    const title = (id: string) => `${id} "${this.target(id)?.title ?? ""}"${id.startsWith("r_") ? " (a record)" : ""}`;
    const pins = this.list(now);
    const off = this.rows().filter((r) => r.off && now.getTime() - new Date(r.at).getTime() < PIN_REST_DAYS * DAY_MS && this.page(r.page));
    const visits = this.visits(now);
    return [
      `Today is ${iso(now)}, a ${now.toLocaleDateString("en-GB", { weekday: "long" })}.`,
      `Pinned now:\n${pins.map((p) => `- ${title(p.page)} by ${p.by === "user" ? "the user" : p.by}${p.until ? ` until ${p.until}` : ""}${p.why ? ` · ${p.why}` : ""}`).join("\n") || "- nothing"}`,
      `Hatchlings hold ${pins.filter((p) => p.by !== "user").length} of ${MAX_HATCHLING_PINS} pins.`,
      `Opened in the last ${VISIT_DAYS} days:\n${visits.map((v) => `- ${title(v.page)} ${v.count} times`).join("\n") || "- nothing recorded"}`,
      off.length ? `The user took these pins off, so leave them unpinned: ${off.map((r) => r.page).join(", ")}` : "",
    ].filter(Boolean).join("\n");
  }

  /** Forgets pins past their day, and visits too old to count. */
  sweep(now = new Date()): void {
    const gone = this.db.run("DELETE FROM pins WHERE by != 'user' AND off = 0 AND until IS NOT NULL AND until < ?", iso(now)).changes;
    this.db.run("DELETE FROM pins WHERE off = 1 AND at < ?", new Date(now.getTime() - PIN_REST_DAYS * DAY_MS).toISOString());
    this.db.run("DELETE FROM visits WHERE day < ?", iso(new Date(now.getTime() - 90 * DAY_MS)));
    if (gone) this.changed();
  }

  /**
   * Whether the daily look should start now. The first time only starts the clock. A day with no page opened and
   * no hatchling pin to reconsider costs nothing: there is no look.
   */
  due(now = new Date()): boolean {
    const last = this.db.meta(LOOKED);
    if (!last) { this.db.setMeta(LOOKED, now.toISOString()); return false; }
    if (now.getTime() - new Date(last).getTime() < DAY_MS) return false;
    if (!this.s.egg.definition.hatchlings.h_first || this.s.runs.running("h_first").length) return false;
    this.sweep(now);
    const pages = Object.values(this.s.egg.definition.pages).length;
    const opened = this.db.get<{ n: number }>("SELECT COALESCE(SUM(count), 0) AS n FROM visits WHERE day >= ?", iso(new Date(last)))?.n ?? 0;
    if (pages < 2 || (!opened && !this.list(now).some((p) => p.by !== "user"))) return false;
    this.db.setMeta(LOOKED, now.toISOString());
    return true;
  }

  /** The first hatchling looks at the pins. It says nothing in the conversation, and keeps its own memory of it. */
  look(now = new Date()): Promise<unknown> {
    return this.s.runs.start({ hatchling: "h_first", origin: "schedule", silent: true, memory: "pins", request: PIN_LOOK, extra: this.notes(now) });
  }
}
