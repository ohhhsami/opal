// Nudges: what the heartbeat raised (plan/32-heartbeat.md). Each waits among the toasts that stay until the owner
// takes it, says not now, or a day passes. Taking one starts its task with the first hatchling it names, here or on its own computer.
import { MAX_NUDGES, type Suggestion as Nudge, shortId } from "@egg/schema";
import type { Services } from "../services.ts";

/** An untouched nudge goes after this long: the next beats look again with fresh eyes. */
export const NUDGE_LIFE_MS = 24 * 3600_000;

type Row = { id: string; at: string; status: string; json: string };
export type NudgeDraft = Omit<Nudge, "id" | "at"> & { task: string };

export class Nudges {
  private s: Services;
  constructor(services: Services) { this.s = services; }
  private get db() { return this.s.egg.db; }

  private rows(status: string): (Nudge & { task: string; status: string })[] {
    return this.db.all<Row>("SELECT id, at, status, json FROM nudges WHERE status = ? ORDER BY at", status).map((r) => ({ ...JSON.parse(r.json), status: r.status }));
  }

  /** What stands open now, oldest first. One past its day goes quietly. */
  list(now = new Date()): Nudge[] {
    const cut = new Date(now.getTime() - NUDGE_LIFE_MS).toISOString();
    if (this.db.run("UPDATE nudges SET status = 'stale' WHERE status = 'open' AND at < ?", cut).changes) queueMicrotask(() => this.changed());
    return this.rows("open").filter((n) => n.at >= cut).map(({ task: _t, status: _s, ...n }) => n);
  }

  /** What was raised in the last day, whatever became of it: the heartbeat never raises it again. */
  recent(now = new Date()): { title: string; status: string }[] {
    const cut = new Date(now.getTime() - NUDGE_LIFE_MS).toISOString();
    return this.db.all<Row>("SELECT id, at, status, json FROM nudges WHERE at >= ? ORDER BY at", cut).map((r) => ({ title: (JSON.parse(r.json) as Nudge).title, status: r.status }));
  }

  private changed(): void { this.s.egg.stream.emit({ type: "nudges", nudges: this.list() }); }

  /** Raises new nudges, up to the open limit. Hatchlings that are not in the egg are left out; with none left, Chief takes it. */
  raise(drafts: NudgeDraft[], now = new Date()): Nudge[] {
    const known = this.s.egg.definition.hatchlings;
    const room = MAX_NUDGES - this.list(now).length;
    const out: Nudge[] = [];
    for (const d of drafts) {
      if (out.length >= room) break;
      const named = [...new Set(d.hatchlings.filter((h) => known[h]))];
      const hatchlings = named.length ? named : known.h_first ? ["h_first"] : [];
      if (!hatchlings.length) continue;
      const n = { ...d, hatchlings, id: `nd_${shortId()}`, at: now.toISOString() };
      this.db.run("INSERT INTO nudges (id, at, status, json) VALUES (?, ?, 'open', ?)", n.id, n.at, JSON.stringify(n));
      const { task: _t, ...shown } = n;
      out.push(shown);
    }
    if (out.length) this.changed();
    return out;
  }

  /** The owner takes a nudge or puts it away. Taken, its first hatchling starts on it. */
  decide(id: string, take: boolean): boolean {
    const n = this.rows("open").find((x) => x.id === id);
    if (!n) return false;
    this.db.run("UPDATE nudges SET status = ? WHERE id = ?", take ? "taken" : "dismissed", id);
    this.changed();
    const h = take ? this.s.egg.definition.hatchlings[n.hatchlings[0]!] : undefined;
    if (!h) return true;
    const others = n.hatchlings.slice(1).map((x) => this.s.egg.definition.hatchlings[x]?.name ?? x);
    const task = `${n.task}${others.length ? `\nIt concerns ${others.join(", ")} too.` : ""}`;
    const fail = (e: Error) => this.s.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) });
    if (h.runs === "cloud+local") void this.s.cloud.runNow(h, task).catch(fail);
    else void this.s.runs.start({ hatchling: h.id, request: task, origin: "chat", busy: "beside", title: n.title, extra: "The user took your heartbeat nudge with one click: do it now, no plan card and no further question unless it changes or removes existing data." }).catch(fail);
    return true;
  }
}
