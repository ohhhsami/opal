// Which hatchlings' computers in the cloud are at work now, and on what (plan/22-room-life.md, TV and console).
// Known the moment the local half starts a run there, and from the state it reads every 15 seconds while one is.
// The room draws a TV for each, and lists each task as work under way.
import { helperIssue } from "../runs/setup-queue.ts";
import { AGENT_PROVIDER, modelQuotaAccess, modelQuotaLabel, type CloudState } from "@egg/schema";
import { taskLabel } from "../hatchlings/room.ts";
import type { Services } from "../services.ts";

/** `task` is what it was asked, whole; `text` its first words. */
export type Working = { hatchling: string; text: string; task: string; since: string };

const EVERY_MS = 15_000;
/** How many looks in a row may go unanswered before a computer is no longer shown at work: two minutes. */
const MISSES = 8;
const BUSY: CloudState["status"][] = ["waking", "running", "waiting-approval"];

export class WorkingComputers {
  private s: Services;
  private now = new Map<string, Working>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private missed = new Map<string, number>();
  private checking = false;
  constructor(services: Services) { this.s = services; }

  list(): Working[] {
    const here = this.s.egg.definition.hatchlings;
    return [...this.now.values()].filter((w) => here[w.hatchling]).sort((a, b) => (a.since < b.since ? -1 : 1));
  }

  /** The local half started a run on this computer. */
  started(hatchling: string, task?: string): void {
    const whole = task ?? this.s.egg.definition.hatchlings[hatchling]?.job ?? "Working";
    this.set(hatchling, { hatchling, text: taskLabel(whole), task: whole, since: this.now.get(hatchling)?.since ?? new Date().toISOString() });
  }

  /** What a read of its state says. A run the cloud started on its own clock shows up here. */
  saw(hatchling: string, status: CloudState["status"], last?: CloudState["lastRun"], now?: CloudState["machine"]["thinksWith"]): void {
    const reported = modelQuotaLabel(last?.outcome);
    const model = modelQuotaAccess(reported);
    // A previous provider's limit no longer blocks this computer.
    const changed = model && now && now.by !== "nothing" && (model.agent !== now.agent || model.key !== (now.by === "key"));
    const label = changed ? undefined : reported;
    if (last && !label) helperIssue(this.s, hatchling, "helper-quota");
    if (last && label) {
      const key = "quota-notice:" + hatchling;
      if (this.s.egg.db.meta(key) !== last.id) {
        this.s.egg.db.setMeta(key, last.id);
        helperIssue(this.s, hatchling, "helper-quota", { title: label, target: model?.key
          ? { kind: "model-key", provider: AGENT_PROVIDER[model.agent] } : { kind: "model-usage" } });
        this.s.egg.stream.emit({ type: "notice", text: `${this.s.talks.name(hatchling)} · ${label}` });
      }
    }
    if (BUSY.includes(status)) { if (!this.now.has(hatchling)) this.started(hatchling, this.s.egg.definition.hatchlings[hatchling]?.job); }
    else if (this.now.delete(hatchling)) this.changed();
  }

  private set(hatchling: string, w: Working): void {
    const before = this.now.get(hatchling);
    this.now.set(hatchling, w);
    if (!before || before.text !== w.text) this.changed();
    this.watch();
  }

  private changed(): void { this.s.egg.stream.emit({ type: "computers", hatchlings: this.list().map((w) => w.hatchling) }); }

  private watch(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.check().catch(() => undefined), EVERY_MS);
    this.timer.unref?.();
  }

  /** One look at each computer thought to be at work. Public for tests. */
  async check(): Promise<void> {
    // One look at a time: a slow cloud does not pile them up.
    if (this.checking) return;
    this.checking = true;
    try {
      for (const id of [...this.now.keys()]) {
        if (!this.s.egg.definition.hatchlings[id]) { this.now.delete(id); this.missed.delete(id); this.changed(); continue; }
        const state = await this.s.cloud.helperState(id).catch(() => null);
        if (state) { this.missed.delete(id); this.saw(id, state.status, state.lastRun, state.machine?.thinksWith); continue; }
        // A computer that cannot be read any more (the cloud gone, its key changed) is not at work for ever.
        const misses = (this.missed.get(id) ?? 0) + 1;
        if (misses < MISSES) this.missed.set(id, misses);
        else { this.missed.delete(id); if (this.now.delete(id)) this.changed(); }
      }
    } finally { this.checking = false; }
    if (!this.now.size) this.stop();
  }

  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }
}
