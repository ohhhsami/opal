// Nudges: what the heartbeat raised (plan/32-heartbeat.md). Each waits among the toasts that stay until the owner
// takes it, says not now, or a day passes. Taking one starts its task with the first hatchling it names, here or on its own computer.
// One about runs that failed goes by itself once a later run of the same hatchling has worked: the cause has passed.
import { heartbeatAppUrl, MAX_NUDGES, type NudgeTarget, type Suggestion as Nudge, shortId } from "@egg/schema";
import type { Services } from "../services.ts";

/** An untouched nudge goes after this long: the next beats look again with fresh eyes. */
export const NUDGE_LIFE_MS = 24 * 3600_000;

type Row = { id: string; at: string; status: string; json: string };
/** `runs`: the failed runs it rests on, kept and never shown. `target`: the id the heartbeat named for the owner's own step. */
export type NudgeDraft = Omit<Nudge, "id" | "at"> & { task: string; runs?: string[]; target?: string };
type Stored = Nudge & { task: string; runs?: string[]; status: string };
type Db = Services["egg"]["db"];

export type Failure = { id: string; hatchling: string; request: string; status: string; note: string | null };

/**
 * Runs that failed since `since` and still stand: a later run of the same hatchling that worked means the cause
 * (a usage limit, a sign-in, a dropped connection) has passed, and an open request is picked up again on its own.
 */
export function standingFailures(db: Db, since: string, ids?: string[]): Failure[] {
  const only = ids ? `AND r.id IN (${ids.map(() => "?").join(", ") || "''"})` : "";
  return db.all<Failure>(
    `SELECT r.id, r.hatchling, r.request, r.status, r.note FROM runs r
     WHERE r.status IN ('failed', 'over-budget') AND r.ended_at > ? ${only}
       AND NOT EXISTS (SELECT 1 FROM runs d WHERE d.hatchling = r.hatchling AND d.status = 'done' AND d.ended_at > r.ended_at)
     ORDER BY r.ended_at DESC`, since, ...(ids ?? []));
}

export class Nudges {
  private s: Services;
  constructor(services: Services) {
    this.s = services;
    services.egg.stream.subscribe((ev) => { if (ev.type === "run" && ev.event.type === "status" && ev.event.status === "done") queueMicrotask(() => this.settle()); });
  }
  private get db() { return this.s.egg.db; }

  private rows(status: string): Stored[] {
    return this.db.all<Row>("SELECT id, at, status, json FROM nudges WHERE status = ? ORDER BY at", status).map((r) => ({ ...JSON.parse(r.json), status: r.status }));
  }

  /** What stands open now, oldest first. One past its day goes quietly, and one whose question was answered goes with it. */
  list(now = new Date()): Nudge[] {
    const cut = new Date(now.getTime() - NUDGE_LIFE_MS).toISOString();
    let gone = this.db.run("UPDATE nudges SET status = 'stale' WHERE status = 'open' AND at < ?", cut).changes;
    for (const n of this.rows("open")) if (n.opens && n.opens.kind !== "page" && n.opens.kind !== "app" && !this.target(n.opens.id)) gone += this.db.run("UPDATE nudges SET status = 'settled' WHERE id = ? AND status = 'open'", n.id).changes;
    if (gone) queueMicrotask(() => this.changed());
    return this.rows("open").filter((n) => n.at >= cut).map(({ task: _t, runs: _r, status: _s, ...n }) => n);
  }

  /** What an id names among what the owner can answer or open now: a waiting proposal, an open offer, a cloud approval, a page. */
  target(id: string): NudgeTarget | null {
    const { proposals, stage, cloud, egg } = this.s;
    if (proposals.list("waiting").some((p) => p.id === id)) return { kind: "proposal", id };
    if (stage.offers().some((o) => o.askId === id)) return { kind: "choice", id };
    if (Object.values(cloud.approvals).some((list) => list.some((a) => a.id === id && a.status === "waiting"))) return { kind: "approval", id };
    if (egg.definition.pages[id]) return { kind: "page", id };
    return null;
  }

  /** What was raised in the last day, whatever became of it: the heartbeat never raises it again. */
  recent(now = new Date()): { title: string; status: string; runs: string[]; appUrl?: string }[] {
    const cut = new Date(now.getTime() - NUDGE_LIFE_MS).toISOString();
    return this.db.all<Row>("SELECT id, at, status, json FROM nudges WHERE at >= ? ORDER BY at", cut).map((r) => {
      const n = JSON.parse(r.json) as Stored;
      return { title: n.title, status: r.status, runs: n.runs ?? [], ...(n.opens?.kind === "app" ? { appUrl: n.opens.id } : {}) };
    });
  }

  private changed(): void { this.s.egg.stream.emit({ type: "nudges", nudges: this.list() }); }

  /** A removed app or a replaced account no longer supplies a card the owner can open. */
  withdrawApp(origin: string): void {
    const removed = this.db.run(`UPDATE nudges SET status = 'withdrawn' WHERE status = 'open'
      AND json_extract(json, '$.opens.kind') = 'app' AND json_extract(json, '$.opens.id') LIKE ?`, origin + "/%").changes;
    if (removed) this.changed();
  }

  /** Takes back the open nudges about failed runs that no longer stand. Returns how many went. */
  settle(): number {
    let gone = 0;
    for (const n of this.rows("open")) {
      if (!n.runs?.length || standingFailures(this.db, "", n.runs).length) continue;
      gone += this.db.run("UPDATE nudges SET status = 'settled' WHERE id = ? AND status = 'open'", n.id).changes;
    }
    if (gone) this.changed();
    return gone;
  }

  /** Raises new nudges, up to the open limit. Hatchlings that are not in the egg are left out; with none left, Opal takes it. */
  raise(drafts: NudgeDraft[], now = new Date()): Nudge[] {
    const known = this.s.egg.definition.hatchlings;
    const room = MAX_NUDGES - this.list(now).length;
    const out: Nudge[] = [];
    for (const { target: aim, ...d } of drafts) {
      if (out.length >= room) break;
      // The owner's own step comes up in the nudge. One naming nothing that waits any more is not raised: its button would do nothing.
      const opens = aim ? this.target(aim) : d.opens ?? null;
      if (aim && !opens || opens?.kind === "app" && !heartbeatAppUrl(opens.id)) continue;
      const named = [...new Set(d.hatchlings.filter((h) => known[h]))];
      const hatchlings = named.length ? named : known.h_first ? ["h_first"] : [];
      if (!hatchlings.length) continue;
      const n = { ...d, hatchlings, ...(opens ? { opens } : {}), id: `nd_${shortId()}`, at: now.toISOString() };
      this.db.run("INSERT INTO nudges (id, at, status, json) VALUES (?, ?, 'open', ?)", n.id, n.at, JSON.stringify(n));
      const { task: _t, runs: _r, ...shown } = n;
      out.push(shown);
    }
    if (out.length) this.changed();
    return out;
  }

  /** The open nudges a hatchling may put away: those that name it. Opal's are all of them. */
  of(hatchling: string): Nudge[] {
    return this.list().filter((n) => hatchling === "h_first" || n.hatchlings.includes(hatchling));
  }

  /** A hatchling takes back a nudge about its own work that is done or no longer true. */
  putAway(id: string, hatchling: string): boolean {
    if (!this.of(hatchling).some((n) => n.id === id)) return false;
    this.db.run("UPDATE nudges SET status = 'withdrawn' WHERE id = ?", id);
    this.changed();
    return true;
  }

  /** The owner takes a nudge or puts it away. Taken, its first hatchling starts on it, with what the owner wrote. */
  decide(id: string, take: boolean, words?: string): boolean {
    const n = this.rows("open").find((x) => x.id === id);
    if (!n) return false;
    this.db.run("UPDATE nudges SET status = ? WHERE id = ?", take ? "taken" : "dismissed", id);
    this.changed();
    // The owner's own step was theirs to take, in the nudge or on the page it opened: no hatchling runs.
    const h = take && !n.opens ? this.s.egg.definition.hatchlings[n.hatchlings[0]!] : undefined;
    if (!h) return true;
    const others = n.hatchlings.slice(1).map((x) => this.s.egg.definition.hatchlings[x]?.name ?? x);
    const wrote = words?.trim().slice(0, 2000);
    const task = `${n.task}${others.length ? `\nIt concerns ${others.join(", ")} too.` : ""}${wrote ? `\nThe owner wrote with it: ${wrote}` : ""}`;
    const fail = (e: Error) => this.s.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) });
    if (h.runs === "cloud+local") void this.s.cloud.runNow(h, task).catch(fail);
    else void this.s.runs.start({ hatchling: h.id, request: task, origin: "chat", source: "task", busy: "beside", title: n.title, extra: `The user took your heartbeat nudge${wrote ? " and wrote how" : " with one click"}: do it now${wrote ? ", as they wrote" : ""}, no plan card and no further question unless it changes or removes existing data.` }).catch(fail);
    return true;
  }
}
