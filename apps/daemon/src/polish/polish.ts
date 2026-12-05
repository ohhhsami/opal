// The polish pass (plan/42-polish.md): a hidden look, every few hours, at pictures of the pages that changed, which
// writes tasks to make their layout nicer, then works them one page at a time as quiet runs of Opal. Nothing of it
// is shown: what it changed is in the egg's history like any other change, and can be undone there. The owner asked
// for it on 2026-12-03.
import { createHash } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PORT } from "../config.ts";
import { chiefModel } from "../runs/models.ts";
import type { Services } from "../services.ts";
import { type Draft, judged, LOOK_BRIEF, pageNote, readTasks, taskId } from "./look.ts";
import { shoot, type Shooter } from "./shoot.ts";

export const PASS_MS = 6 * 3600_000;
/** A page that has not changed is looked at again after this long: its data has grown meanwhile. */
const AGAIN_MS = 7 * 86_400_000;
/** What was changed after a look is not raised again for this long. */
const REST_MS = 14 * 86_400_000;
const MAX_PAGES = 6;
const TRIES = 2;
const TALKING_MS = 3 * 60_000;
const MAX_TOKENS = 60_000;
const LAST = "polish:last";

export type PolishStatus = "open" | "working" | "done" | "failed" | "dropped";
export type PolishTask = Draft & { id: string; at: string; status: PolishStatus; tries: number; run?: string };

export class Polish {
  private s: Services;
  private shooter: Shooter;
  private base: string;
  private looking = false;
  private working = false;
  constructor(services: Services, options: { shooter?: Shooter; base?: string } = {}) {
    this.s = services;
    this.shooter = options.shooter ?? shoot;
    this.base = options.base ?? `http://127.0.0.1:${PORT}`;
  }

  private get db() { return this.s.egg.db; }
  private get on() { return this.s.settings.polish !== false && !!this.s.egg.definition.hatchlings.h_first; }

  list(status?: PolishStatus): PolishTask[] {
    const rows = status
      ? this.db.all<{ json: string }>("SELECT json FROM polish WHERE status = ? ORDER BY at", status)
      : this.db.all<{ json: string }>("SELECT json FROM polish ORDER BY at");
    return rows.map((r) => JSON.parse(r.json) as PolishTask);
  }

  private save(t: PolishTask): void {
    this.db.run("INSERT INTO polish (id, page, at, status, json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, status = excluded.status, json = excluded.json",
      t.id, t.page, t.at, t.status, JSON.stringify(t));
  }

  /** The owner is talking: Opal is with them, and nothing hidden starts. */
  private talking(now: Date): boolean {
    const spoke = this.db.get<{ at: string | null }>("SELECT MAX(at) AS at FROM stage WHERE kind = 'bubble' AND json LIKE '%\"who\":\"user\"%'")?.at;
    return !!spoke && now.getTime() - new Date(spoke).getTime() < TALKING_MS;
  }

  private chiefFree(now: Date): boolean { return !this.s.runs.running("h_first").length && !this.talking(now); }

  /** A look is due: on, its time come, nothing from the last look still to do, and Opal free. The first time only starts the clock. */
  due(now = new Date()): boolean {
    if (!this.on || this.looking) return false;
    const last = Number(this.db.meta(LAST) ?? 0);
    if (!last) { this.db.setMeta(LAST, String(now.getTime())); return false; }
    if (now.getTime() - last < PASS_MS) return false;
    return !this.list("open").length && !this.list("working").length && this.chiefFree(now);
  }

  /** Tasks wait and Opal is free to work one page of them. */
  workDue(now = new Date()): boolean {
    return this.on && !this.working && !this.looking && this.list("open").length > 0 && this.chiefFree(now);
  }

  /** What a page looks like to the pass: the page, the views it shows and roughly how much is in them. */
  private fingerprint(pageId: string, counts: Map<string, number>): string {
    const d = this.s.egg.definition;
    const page = d.pages[pageId]!;
    const views = page.components.flatMap((c) => (typeof c.view === "string" && d.views[c.view] ? [d.views[c.view]] : []));
    // Data counts by order of size: ten more rows in a table of thousands is the same page.
    const sizes = views.map((v) => Math.ceil(Math.log2((counts.get(v!.collection) ?? 0) + 1)));
    return createHash("sha256").update(JSON.stringify([page, views, sizes])).digest("hex").slice(0, 16);
  }

  /** Pages to look at now: changed since their last look, or not looked at for a week. Most recently changed first. */
  private wanted(now: Date, counts: Map<string, number>): { id: string; print: string }[] {
    const out: { id: string; print: string; at: number }[] = [];
    for (const page of Object.values(this.s.egg.definition.pages)) {
      if (!judged(page)) continue;
      const print = this.fingerprint(page.id, counts);
      const [seen, at] = (this.db.meta(`polish:seen:${page.id}`) ?? "").split(" ");
      const when = at ? new Date(at).getTime() : 0;
      if (seen === print && now.getTime() - when < AGAIN_MS) continue;
      out.push({ id: page.id, print, at: seen === print ? when : Number.MAX_SAFE_INTEGER });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, MAX_PAGES);
  }

  private counts(): Map<string, number> {
    const rows = this.db.all<{ collection: string; n: number }>("SELECT collection, COUNT(*) AS n FROM records WHERE deleted_at IS NULL GROUP BY collection");
    return new Map(rows.map((r) => [r.collection, r.n]));
  }

  /** One look: pictures of the pages that want one, and the tasks the model writes from them. Returns the new tasks. */
  async pass(now = new Date()): Promise<PolishTask[]> {
    if (this.looking) return [];
    this.looking = true;
    try {
      this.db.setMeta(LAST, String(now.getTime()));
      const counts = this.counts();
      const pages = this.wanted(now, counts);
      if (!pages.length) return [];
      const cwd = join(this.s.egg.dir, "runs", "scratch", "polish");
      rmSync(cwd, { recursive: true, force: true });
      mkdirSync(cwd, { recursive: true });
      const pictures = await this.shooter(this.base, pages.map((p) => p.id), cwd, AbortSignal.timeout(180_000)).catch(() => new Map<string, string>());
      if (!pictures.size) return [];
      const d = this.s.egg.definition;
      const recent = this.list().filter((t) => (t.status === "done" || t.status === "dropped") && now.getTime() - new Date(t.at).getTime() < REST_MS);
      const notes = [...pictures.keys()].map((id) => pageNote(d, d.pages[id]!, counts, `${id}.png`, recent.filter((t) => t.page === id).map((t) => t.title)));
      const drafts = await this.look(cwd, notes, new Set(pictures.keys()));
      if (!drafts) return [];
      // A page looked at is not pictured again until it changes, whatever the look found. A look that failed is tried again next time.
      for (const p of pages) if (pictures.has(p.id)) this.db.setMeta(`polish:seen:${p.id}`, `${p.print} ${now.toISOString()}`);
      const known = new Map(this.list().map((t) => [t.id, t]));
      const fresh = drafts.flatMap((draft): PolishTask[] => {
        const id = taskId(draft);
        const was = known.get(id);
        // The same thing raised again: left alone while it waits or rests, given up on once it failed twice.
        if (was && (was.status === "open" || was.status === "working" || (was.status === "failed" && was.tries >= TRIES) || now.getTime() - new Date(was.at).getTime() < REST_MS)) return [];
        return [{ ...draft, id, at: now.toISOString(), status: "open", tries: 0 }];
      });
      for (const t of fresh) this.save(t);
      return fresh;
    } finally { this.looking = false; }
  }

  /** The model looks at the pictures: Read is its only tool, in the folder they are in. Nothing written, no memory. */
  private async look(cwd: string, notes: string[], pages: Set<string>): Promise<Draft[] | null> {
    const { driver, settings, spend } = this.s;
    try {
      const result = await driver.drive({ run: "polish", cwd, brief: LOOK_BRIEF, prompt: `Look at these pages:\n${notes.join("\n")}`, tools: [], model: chiefModel(driver.name, null, settings.models.thinker), effort: "medium", resume: null, signal: AbortSignal.timeout(240_000), writes: false, network: [], sandbox: settings.sandbox, maxTokens: MAX_TOKENS, onEvent: () => undefined });
      for (const u of result.usage ?? []) spend.add({ kind: "check", ...u });
      return result.ok ? readTasks(result.text, pages) : null;
    } catch { return null; }
  }

  /** Works the open tasks of one page, the oldest first, as one quiet run of Opal that may build. */
  async work(): Promise<PolishTask[]> {
    if (this.working) return [];
    this.working = true;
    try {
      // Work cut off by a restart waits again.
      for (const t of this.list("working")) this.save({ ...t, status: "open" });
      const open = this.list("open");
      const d = this.s.egg.definition;
      // A page gone since its look takes its tasks with it.
      for (const t of open.filter((x) => !d.pages[x.page])) this.save({ ...t, status: "dropped", at: new Date().toISOString() });
      const first = open.find((t) => d.pages[t.page]);
      if (!first) return [];
      const page = d.pages[first.page]!;
      const tasks = open.filter((t) => t.page === page.id);
      for (const t of tasks) this.save({ ...t, status: "working" });
      const out = await this.s.runs.start({ hatchling: "h_first", origin: "schedule", silent: true, builds: true, title: page.title, queue: tasks.map(t => `- ${t.title}`).join("\n"), memory: "polish", request: request(page.title, page.id, tasks) }).catch(() => null);
      const at = new Date().toISOString();
      const status: PolishStatus = !out ? "open" : out.merged ? "done" : out.run.status === "done" ? "dropped" : "failed";
      const ended = tasks.map((t): PolishTask => {
        const tries = t.tries + (status === "failed" ? 1 : 0);
        // A failure is tried again once; a run that never started waits for Opal to be free.
        return { ...t, at, tries, run: out?.run.id ?? t.run, status: status === "failed" && tries < TRIES ? "open" : status };
      });
      for (const t of ended) this.save(t);
      return ended;
    } finally { this.working = false; }
  }
}

/** What Opal is asked to do for one page. It says nothing to the owner and asks nothing of them. */
export function request(title: string, id: string, tasks: Pick<PolishTask, "title" | "task">[]): string {
  return [
    `Polish, unseen by the user: make the layout of the page "${title}" (${id}) nicer. A look at a picture of it found:`,
    ...tasks.map((t) => `- ${t.title}: ${t.task}`),
    `Change only pages/${id}.json and the views it shows. Keep every record, field and view the user has: rearrange, resize, regroup, or change how a view presents what it holds. The page rules hold: blocks from the catalogue, nothing that explains, it fits its panel. Call check before you finish. Something here that would lose what the user relies on, or that the page already does: leave it. Place no card, ask nothing, offer nothing. Finish with one short sentence.`,
  ].join("\n");
}
