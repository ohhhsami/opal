// Changes waiting for the user. Risky results become proposals; a run never needs blanket permission.
import { viewFit } from "../personal/view-fit.ts";
import { checkBindings } from "../cloud/app-access.ts";
import { range } from "../personal/time.ts";
import { newId, onThisMac, type Proposal } from "@egg/schema";
import { applyOps } from "../data/ops.ts";
import { applyPendingMigrations, applyStructure } from "../definition/structure.ts";
import { applyGrow, applyMerge, type Growth } from "./grow.ts";
import { asksOf, setAsking } from "./approvals.ts";
import { widenScope } from "./keepers.ts";
import type { Services } from "../services.ts";
import type { AppWork } from "../runs/app-handoff.ts";
import { signal } from "../stage.ts";

/** A proposal once answered. `failed`: why it could not go in. */
export type Decided = Proposal & { failed?: string };

/**
 * A proposal as it is kept. An arrival card raised before the bus was kept with the kind "stork": it is read as
 * "bus", so a card still waiting in an older egg opens and can be answered. Nothing writes the old kind any more.
 */
function stored(row: { json: string; status: string }): Proposal {
  const p = JSON.parse(row.json) as Omit<Proposal, "kind"> & { kind: Proposal["kind"] | "stork" };
  return { ...p, kind: p.kind === "stork" ? "bus" : p.kind, status: row.status as Proposal["status"] };
}

export class Proposals {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  create(p: Omit<Proposal, "id" | "at" | "status">): Proposal {
    const proposal: Proposal = { ...p, id: newId("pr"), at: new Date().toISOString(), status: "waiting" };
    this.s.egg.db.run("INSERT INTO proposals (id, at, status, json) VALUES (?, ?, 'waiting', ?)", proposal.id, proposal.at, JSON.stringify(proposal));
    this.s.egg.stream.emit({ type: "proposal", proposal });
    return proposal;
  }

  /** Adds to a waiting proposal's payload: an arrival card that carries the newcomer's first job. */
  attach(id: string, more: Record<string, unknown>): void {
    const p = this.get(id);
    if (!p) return;
    const next = { ...p, payload: { ...(p.payload as object), ...more } };
    this.s.egg.db.run("UPDATE proposals SET json = ? WHERE id = ?", JSON.stringify(next), id);
  }

  /** A newcomer the owner let in starts on the job it was asked in for, and the owner's request goes with it. */
  private firstJob(p: Proposal, file: unknown): void {
    const job = p.payload as AppWork & { task?: string; queue?: string; title?: string; request?: string | null; thread?: string | null; talk?: string | null };
    const id = (file as { id?: string }).id;
    if (!job.task || !id) return;
    // Earlier cards kept the talk in thread, and no value at all for the stage.
    const talk = (job.talk === undefined ? job.thread : job.talk) ?? undefined;
    const thread = (job.request && this.s.runs.requests.threadOf(job.request)) || job.thread || undefined;
    const step = this.s.steps.queue({ hatchling: id, request: job.task, queue: job.queue, origin: "chat", source: "approval", busy: "beside", here: true, title: job.title, goal: job.request ? this.s.runs.requests.get(job.request)?.goal : undefined, talk, thread,
      appTask: job.appTask, bindings: job.bindings, appChange: job.appChange,
      extra: `You were brought in to do this for the user. Do it fully, then say in a sentence or two what you did. Your words go to the user.` }, job.request ?? undefined, undefined, "arrival:" + p.id);
    void this.s.steps.dispatch(step)
      .catch((e: Error) => this.s.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  list(status?: Proposal["status"]): Proposal[] {
    const rows = status ? this.s.egg.db.all<{ json: string; status: string }>("SELECT json, status FROM proposals WHERE status = ? ORDER BY at DESC", status)
      : this.s.egg.db.all<{ json: string; status: string }>("SELECT json, status FROM proposals ORDER BY at DESC LIMIT 100");
    return rows.map(stored);
  }

  get(id: string): Proposal | undefined {
    const row = this.s.egg.db.get<{ json: string; status: string }>("SELECT json, status FROM proposals WHERE id = ?", id);
    return row && stored(row);
  }

  private recordDecision(p: Proposal, status: Proposal["status"], reason?: string, requireWaiting = false): void {
    const changed = this.s.egg.db.run(`UPDATE proposals SET status=? WHERE id=?${requireWaiting ? " AND status='waiting'" : ""}`, status, p.id);
    if (!changed.changes) throw new Error("This proposal has already been answered.");
    if (status !== "waiting") void this.s.inStep.decided(p, status === "stale" ? "stale" : status === "accepted", reason).catch(() => undefined);
  }

  private settle(p: Proposal, status: Proposal["status"], reason?: string): Proposal {
    this.s.egg.db.transaction(() => this.recordDecision(p, status, reason));
    return this.announce(p, status);
  }

  private announce(p: Proposal, status: Proposal["status"]): Proposal {
    const next = { ...p, status };
    this.s.egg.stream.emit({ type: "proposal", proposal: next });
    if (p.run && ["definition", "conflict", "data-ops"].includes(p.kind)) this.s.runs.requests.resumeChecks(this.s.judge);
    return next;
  }

  /** Takes a waiting proposal back because the talk moved past it. Nobody declined it, so nothing is learned from it. */
  async withdraw(id: string): Promise<Proposal | undefined> {
    const p = this.get(id);
    if (!p || p.status !== "waiting") return p;
    if (p.kind === "definition" || p.kind === "conflict") await this.s.egg.gate.close((p.payload as { run: string }).run).catch(() => undefined);
    signal(this.s.egg, "proposal-withdrawn", p.hatchling, { title: p.title });
    return this.settle(p, "stale");
  }

  /**
   * What the owner wrote with their answer reaches the hatchling as their next words, so a card with several points
   * can be answered point by point: "yes to the first, not the second". On this Mac it is a turn beside; a cloud
   * half runs with it now.
   */
  private replied(p: Proposal, accepted: boolean, comment?: string): void {
    const words = comment?.trim().slice(0, 2000);
    const h = words ? this.s.egg.definition.hatchlings[p.hatchling] : undefined;
    if (!words || !h) return;
    const said = accepted ? `The owner accepted "${p.title}" and wrote: ${words}` : `The owner did not take "${p.title}" as it was, and wrote: ${words}`;
    const fail = (e: Error) => this.s.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) });
    if (h.runs === "cloud+local") void this.s.cloud.runNow(h, said).catch(fail);
    else void this.s.runs.start({ hatchling: h.id, request: words, origin: "chat", source: "approval", busy: "beside", title: p.title, extra: `${said}\nDo what they wrote, point by point. ${accepted ? "What was accepted is in already." : "Nothing of it went in."}` }).catch(fail);
  }

  /** Answers being carried out. A second press while one is joins it, so nothing is done twice. */
  private inFlight = new Map<string, Promise<Decided>>();
  deciding(id: string): boolean { return this.inFlight.has(id); }

  /**
   * `always`: the owner also said not to ask this hatchling about this kind of thing again. One that could not go in
   * comes back stale, with `failed` saying why in the owner's words.
   */
  decide(id: string, accept: boolean, comment?: string, always = false): Promise<Decided> {
    const going = this.inFlight.get(id);
    if (going) return going;
    const work = this.carryOut(id, accept, comment, always).finally(() => this.inFlight.delete(id));
    this.inFlight.set(id, work);
    return work;
  }

  private async carryOut(id: string, accept: boolean, comment?: string, always = false): Promise<Decided> {
    const p = this.get(id);
    if (!p) throw new Error("No such proposal");
    if (p.status !== "waiting") return p;
    const egg = this.s.egg;
    const hatchling = egg.definition.hatchlings[p.hatchling];
    if (p.kind === "rail-view") {
      const {place, workspace} = p.payload as {place: import("@egg/schema").PersonalPlace; workspace:string};
      if (accept && viewFit(this.s,this.s.personal.summary(range(Intl.DateTimeFormat().resolvedOptions().timeZone)),place).kind !== "aggregate")
        return { ...this.settle(p,"stale"), failed:"The suggested view no longer adds anything to your workspace." };
      const status = accept ? "accepted" : "declined";
      this.s.personal.pin(place, accept, workspace, () => this.recordDecision(p, status, comment, true));
      this.replied(p, accept, comment);
      return this.announce(p, status);
    }
    if (p.kind === "world-post") {
      // The words on the card go up as they stand, or not at all. What the owner wrote with their answer is kept as
      // something to leave out: it never reaches the helper as words to act on (plan/49-world-posts.md).
      if (accept) {
        try { await this.s.worldPosts.send(p); }
        catch (e) {
          const failed = (e as Error).message.slice(0, 120) || "It could not go up";
          if ((e as { again?: boolean }).again) return { ...p, failed };
          this.s.worldPosts.answered(p);
          return { ...this.settle(p, "stale"), failed };
        }
      }
      this.s.worldPosts.answered(p, comment);
      return this.settle(p, accept ? "accepted" : "declined");
    }
    if (!accept) {
      signal(egg, "proposal-declined", p.hatchling, { title: p.title, comment: comment ?? null });
      if (p.kind === "definition" || p.kind === "conflict") await egg.gate.close((p.payload as { run: string }).run).catch(() => undefined);
      this.s.onDecision?.(p, false, comment);
      // A newcomer declined: the job it was asked in for is Opal's to find another way for.
      const asked = (p.payload as { request?: string | null }).request;
      if (p.kind === "bus" && asked) this.s.runs.requests.reopen(asked, "You declined the helper", "owner");
      this.replied(p, false, comment);
      return this.settle(p, "declined", comment);
    }
    try {
      switch (p.kind) {
        case "definition":
        case "conflict": {
          if (!hatchling) throw new Error("Its assistant is gone");
          // A change held from a run on this Mac had the reach of one; one from a cloud half keeps its file's.
          const cloud = String((p.payload as { run?: string }).run ?? "").startsWith("run_cloud_");
          const result = await egg.gate.acceptHeld(p, cloud ? hatchling : onThisMac(hatchling));
          if (result.status === "rejected") return { ...this.settle(p, "stale", result.errors[0]?.message), failed: (result.errors[0]?.message ?? "This change no longer fits").slice(0, 120) };
          if (result.status === "conflict") return { ...this.settle(p, "stale"), failed: "Something else changed the same thing first" };
          await applyPendingMigrations(egg);
          // Records the run kept for the collections it built go in with it.
          const run = String((p.payload as { run?: string }).run ?? "");
          if (run) this.s.runs.landData(run, hatchling);
          break;
        }
        case "data-ops":
          applyOps(egg.data, { actor: p.hatchling, run: p.run ?? undefined, reason: p.why, ops: (p.payload as { ops: unknown[] }).ops }, { recordCommit: () => this.recordDecision(p, "accepted", comment, true), scope: hatchling && (p.payload as { inbox?: number }).inbox === undefined ? onThisMac(hatchling).scope : hatchling?.scope });
          break;
        case "structure":
          await applyStructure(egg, (p.payload as { action: unknown }).action, p.hatchling);
          break;
        case "bus": {
          const { hatchling: file, bindings, request } = p.payload as AppWork & { hatchling: unknown; request?: string };
          if (bindings?.length) {
            const state = await checkBindings(this.s, bindings);
            const parent = request && this.s.runs.requests.get(request);
            if (request && (!parent || parent.run !== p.run || parent.status === "dropped")) throw new Error("The original request changed.");
            if (state === "unavailable") return { ...p, failed: "Couldn’t check app access. Try again shortly." };
            if (state === "changed") {
              if (request) this.s.runs.requests.reopen(request, "Check app access before continuing");
              throw new Error("Check app access before bringing in this helper.");
            }
          }
          // A card raised mid-build may name collections the build has not landed yet: it arrives once it has.
          if (p.run && this.s.runs.inFlight(p.run)) {
            void this.s.bus.arrive(file, !!(p.payload as { task?: string }).task, this.s.runs.ended(p.run)).then(() => this.firstJob(p, file)).catch((e: Error) => {
              egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) });
              this.settle(p, "stale");
            });
            break;
          }
          await this.s.bus.arrive(file, !!(p.payload as { task?: string }).task);
          this.firstJob(p, file);
          break;
        }
        case "scope":
          if (!hatchling) throw new Error("Its assistant is gone");
          await widenScope(this.s, hatchling, (p.payload as { collections: string[] }).collections);
          break;
        case "grow":
          if (!hatchling) throw new Error("Its assistant is gone");
          await applyGrow(this.s, hatchling, p.payload as Growth);
          break;
        case "merge": {
          const m = p.payload as { into: string; from: string; job?: string };
          await applyMerge(this.s, m.into, m.from, m.job);
          break;
        }
        case "question":
          break;
      }
    } catch (e) {
      const current = this.get(id);
      if (current && current.status !== "waiting") return current;
      return { ...this.settle(p, "stale", (e as Error).message), failed: (e as Error).message.slice(0, 120) || "It could not go in" };
    }
    if (always && hatchling && asksOf(p).length) await setAsking(this.s, hatchling.id, asksOf(p), false, "user");
    this.s.onDecision?.(p, true, comment);
    this.replied(p, true, comment);
    return p.kind === "data-ops" ? this.announce(p, "accepted") : this.settle(p, "accepted", comment);
  }
}
