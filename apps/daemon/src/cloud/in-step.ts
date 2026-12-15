// Keeps each cloud half in step with the egg (plan/09-cloud-halves.md): it hears the owner's decision on what it
// proposed, it is sent the egg again shortly after the egg changes, and a hatchling that is let go, or undone,
// has its computer stopped and its clock paused. Its computer and workspace stay, so an undo brings it back whole.
import { type Hatchling, type Proposal, routinesOf, scopeAllows, withoutAppTriggers, withRoutines } from "@egg/schema";
import { accountStamp } from "../runs/setup-work.ts";
import { reconcileHelperSetups } from "../runs/setup-queue.ts";
import type { Services } from "../services.ts";

const SETTLE_MS = 60_000;
const KNOWN = "cloud:known";

export class InStep {
  private s: Services;
  private changing = Promise.resolve();
  private dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(services: Services) { this.s = services; }

  /**
   * The owner accepted or declined something a cloud half proposed. A held item is acknowledged again with what
   * they chose, so a decline joins the cloud half's "turned down before" and is not proposed again.
   */
  async decided(p: Proposal, accepted: boolean | "stale", comment?: string): Promise<void> {
    const h = this.s.egg.definition.hatchlings[p.hatchling];
    if (!h || h.runs !== "cloud+local") return;
    const seq = inboxSeqOf(p);
    if (seq === null) return;
    const note = accepted === "stale" ? comment || "This change no longer fits." : `${accepted ? "Accepted" : "Declined"} by the owner${comment?.trim() ? `: ${comment.trim()}` : ""}`;
    this.s.cloud.recordReceipt(h.id, { seq, outcome: accepted === "stale" ? "stale" : accepted ? "applied" : "rejected", note: note.slice(0, 300) }, p.run ?? undefined);
    if (this.s.cloud.connected) await this.s.cloud.sendReceipts(h.id);
  }

  /** Something in the egg changed. Halves that can see it get a fresh digest once things settle. */
  changed(collections: string[] | "all"): void {
    if (!this.s.cloud.connected) return;
    for (const h of this.s.cloud.halves()) {
      if (collections === "all" || h.kind === "first" || collections.some((c) => scopeAllows(h.scope.read, c))) this.dirty.add(h.id);
    }
    if (!this.dirty.size || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.flush().catch(() => undefined); }, SETTLE_MS);
    this.timer.unref?.();
  }

  /** Sends the waiting digests now. Public for tests. */
  async flush(): Promise<void> {
    const ids = [...this.dirty];
    this.dirty.clear();
    for (const id of ids) {
      const h = this.s.cloud.halves().find((x) => x.id === id);
      // One half whose digest cannot be made or sent does not keep the others from theirs.
      try { if (h) await this.s.cloud.call("PUT", `/h/${id}/digest`, this.s.cloud.digest(h)); } catch { /* it gets the next one */ }
    }
  }

  /**
   * After a definition change: a cloud hatchling whose file is gone has its run stopped and every routine paused
   * in the cloud. One that comes back is set up again as it is.
   */
  reconcile(): Promise<void> {
    reconcileHelperSetups(this.s);
    const change = this.changing.then(() => this.update());
    this.changing = change.catch(() => undefined);
    return change;
  }

  private async update(): Promise<void> {
    if (!this.s.cloud.connected) return;
    const shared = !this.s.cloud.own;
    const mark = this.s.reach.setupMark;
    const stamp = shared ? accountStamp(this.s) : undefined;
    const known = this.known();
    const now = Object.fromEntries(Object.values(this.s.egg.definition.hatchlings).filter((h) => h.runs === "cloud+local").map((h) => [h.id, h]));
    for (const [id, last] of Object.entries(known)) {
      if (now[id] || id === "h_first") continue;
      if (this.s.reach.setupMark !== mark) return;
      if (shared) {
        // Older versions paused departed helpers but left them counted. Revisit those once per account.
        if (last.released === stamp) continue;
        try {
          const result = await this.s.cloud.call<{ parked: boolean }>("POST", `/h/${id}/park`, { egg: this.s.egg.name });
          if (result.parked) known[id] = { h: last.h, gone: true, released: stamp };
          continue;
        } catch (error) {
          // During rollout an older worker still needs the stop and pause below.
          if (!(error instanceof Error && error.message.startsWith("Cloud 404:"))) continue;
        }
      }
      if (last.gone) continue;
      await this.s.cloud.call("POST", `/h/${id}/stop`).catch(() => undefined);
      // Gone only once the cloud has been told: one that could not be reached is told the next time, or it
      // would go on running its routines there with nobody here to hear them.
      const told = await this.s.cloud.call("POST", `/h/${id}/provision`, { hatchling: withoutAppTriggers(paused(last.h)), egg: this.s.egg.name }).then(() => true, () => false);
      if (told) known[id] = { h: last.h, gone: true };
    }
    for (const h of Object.values(now)) {
      if (this.s.reach.setupMark !== mark) return;
      if (known[h.id]?.gone) await this.s.cloud.provision(h).catch(() => undefined);
      known[h.id] = { h, gone: false };
    }
    this.s.egg.db.setMeta(KNOWN, JSON.stringify(known));
  }

  private known(): Record<string, { h: Hatchling; gone: boolean; released?: string }> {
    try { return JSON.parse(this.s.egg.db.meta(KNOWN) ?? "{}"); } catch { return {}; }
  }

  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }
}

/** The inbox item a held proposal came from: kept in a data change, and in the run id of a held definition change. */
function inboxSeqOf(p: Proposal): number | null {
  const payload = p.payload as { inbox?: number; run?: string } | null;
  if (typeof payload?.inbox === "number") return payload.inbox;
  const m = /^run_cloud_.+_(\d+)$/.exec(payload?.run ?? p.run ?? "");
  return m ? Number(m[1]) : null;
}

const paused = (h: Hatchling): Hatchling => withRoutines(h, routinesOf(h).map((r) => ({ ...r, paused: true })));
