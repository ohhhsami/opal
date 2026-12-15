// One Durable Object per hatchling: its identity, schedule, memory, inbox, activity log, budget (when on), approvals and machine.
// It is always reachable and costs almost nothing idle. The machine it drives is asleep most of the time.
import { assistantName, appTriggerOf, appTriggersOf, Provision, routinesOf, routineTask, wantOf, type ActivityEntry, type Approval, type CallRung, type ChannelName, type MessageAsked, type Hatchling, type Scope } from "@egg/schema";
import { Agent } from "agents";
import { handle, stateOf, type Hooks } from "./api.ts";
import type { ChatBegun, Decided, Decision } from "./channels/phone.ts";
import type { Core, Identity } from "./core.ts";
import { errorText, fail, json, readJson } from "./http.ts";
import { approvalStatus, askApproval, propose, remember, supervise, type Proposed } from "./inside.ts";
import { appCall, type AppAnswer, type AppAsk } from "./inside-apps.ts";
import { payCall, type PayAnswer, type PayAsk } from "./inside-pay.ts";
import { loginCall, type LoginAnswer, type LoginAsk } from "./inside-login.ts";
import { IDLE_MS, Machine } from "./machine/machine.ts";
import { startSupervised, type Supervised } from "./machine/processes.ts";
import { Screen } from "./machine/screen.ts";
import { Shell } from "./machine/shell.ts";
import { teaching } from "./machine/teach.ts";
import { afterTerminal, decideThinking } from "./machine/sign-in.ts";
import { matchRoute } from "./routes.ts";
import { afterRun, beginChat, chatChannel, drainWork, recoverWork, sayNow } from "./run/chat.ts";
import { fire, type Fired as AppFired } from "./run/fire.ts";
import { enqueue } from "./run/work-queue.ts";
import { RunLoop } from "./run/loop.ts";
import type { AppEvent } from "./sources/app-events.ts";
import { nextRun, validZone } from "./run/schedule.ts";
import { logActivity } from "./store/activity.ts";
import { decide, expireApprovals } from "./store/approvals.ts";
import { deriveKey } from "./store/proposals.ts";
import { readDigest } from "./store/digest.ts";
import { appendItem } from "./store/inbox.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, migrate, putBlob, setMeta, type Sql } from "./store/sql.ts";
import { hubOf, whose } from "./whose.ts";

const HOUSEKEEP_SECONDS = 300;
type Chain = "tickRun" | "housekeep";
type Fired = { id: string };

export class HatchlingAgent extends Agent<Env> {
  readonly #sql: Sql;
  readonly #core: Core;
  readonly #screen: Screen;
  readonly #shell: Shell;
  readonly #loop: RunLoop;
  readonly #hooks: Hooks;
  /** Blocked hosts already logged, so a page full of trackers does not flood the log. */
  readonly #blocked = new Set<string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql: Sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrate(sql);
    this.#sql = sql;
    // A copy's helper is named by the copy and its id (whose.ts). The Mac knows it by its id; storage by the whole name.
    const object = this.name;
    const id = whose(object).helper;
    const hub = () => hubOf(env, object);
    const machine = new Machine(ctx, env, sql, object, () => this.#identity()?.model ?? env.EGG_MODEL, (kind, text) => this.#log(kind, text));
    // Programs a hatchling registered do not survive sleep. They come back on every start, whoever asked for it.
    machine.woke = async (origin) => {
      this.#log("note", `Machine woke (${origin})`);
      await startSupervised(machine, sql);
      // Whoever woke it, a machine that is up is looked after: saved while it runs, and saved before it sleeps.
      await this.#after(HOUSEKEEP_SECONDS, "housekeep");
    };
    // Cloudflare stops a machine shortly after its object goes quiet, unless the object now in memory has said
    // how long to keep it. Every new instance of this object has to say so again, or any request at all, even
    // one that only reads the state, would end with the machine stopped and its unsaved work lost.
    if (ctx.container?.running) {
      void ctx.blockConcurrencyWhile(async () => {
        await machine.keepAwake();
        await this.#after(HOUSEKEEP_SECONDS, "housekeep").catch(() => undefined);
      });
    }
    this.#screen = new Screen(machine, () => this.#identity()?.hatchling.scope.internet ?? null, () => this.#after(HOUSEKEEP_SECONDS, "housekeep"));
    this.lifecycle.use(this.#screen);
    this.#shell = new Shell(machine, {
      provisioned: () => this.#identity() !== null,
      woke: () => this.#after(HOUSEKEEP_SECONDS, "housekeep"),
      ended: () => afterTerminal(this.#core),
    });
    this.lifecycle.use(this.#shell);
    this.#core = {
      id, object, hub, env, sql, machine,
      identity: () => {
        const identity = this.#identity();
        if (!identity) throw new Error("not provisioned");
        return identity;
      },
      log: (kind, text, run) => this.#log(kind, text, run),
      append: (item) => {
        const appended = appendItem(sql, id, item, new Date());
        if (appended.fresh) ctx.waitUntil(hub().nudge({ type: "inbox", hatchling: id, seq: appended.seq }));
        return appended;
      },
      after: (seconds, callback) => this.#after(seconds, callback),
      background: (work) => ctx.waitUntil(this.keepAliveWhile(work).catch((cause) => this.#log("error", errorText(cause)))),
      watched: () => this.#watched(),
      say: (text, reply, channel, request, operation) => hub().channelSay(channel ?? chatChannel(sql), text, reply, request, operation),
      ended: (run) => afterRun(this.#core, this.#loop, run),
    };
    this.#loop = new RunLoop(this.#core);
    if (this.#identity()) ctx.waitUntil(recoverWork(this.#core, this.#loop).catch(cause => this.#log("error", errorText(cause))));
    this.#hooks = {
      loop: this.#loop,
      adopt: (hatchling) => this.#adopt(hatchling),
      housekeeping: () => this.#after(HOUSEKEEP_SECONDS, "housekeep"),
      destroyLater: async () => void (await this.schedule(10, "selfDestruct")),
    };
  }

  // The daemon's side. The worker has already checked the bearer token.

  override async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = matchRoute(request.method, url.pathname);
    if (!route || route.id !== this.#core.id) return fail(404, "unknown route");
    if (route.name === "provision") return this.#provision(request);
    if (!this.#identity()) return fail(404, "not provisioned");
    try {
      return await handle(route, request, url, this.#core, this.#hooks);
    } catch (cause) {
      this.#log("error", `${route.name}: ${errorText(cause)}`);
      return fail(500, "failed", errorText(cause));
    }
  }

  /** Creates or updates the hatchling. The machine itself is built on first use, from the base image. */
  async #provision(request: Request): Promise<Response> {
    const body = Provision.safeParse(await readJson(request));
    if (!body.success) return fail(400, "invalid body", body.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`));
    const { hatchling, egg, model } = body.data;
    // The app sends the agent only when the owner chose one. With none, each run picks from what there is to think with.
    const agent = body.data.agent ?? null;
    // Each provider has its own model names. With none given, Claude uses the worker's default and the others their own.
    const chosen = model ?? hatchling.model ?? (agent === "codex" ? "" : this.env.EGG_MODEL);
    const access = request.headers.get("x-egg-model-access");
    if (access !== null && (access !== "subscription" && access !== "key" || !agent)) return fail(400, "invalid model access");
    if (hatchling.id !== this.#core.id) return fail(400, "the helper id does not match the path");
    if (hatchling.runs !== "cloud+local") return fail(400, "this helper has no cloud half");
    const first = this.#identity() === null;
    const tz = validZone(request.headers.get("x-egg-timezone") ?? this.#identity()?.tz);
    setMeta(this.#sql, "identity", { hatchling, egg, model: chosen, tz, agent, access: access ?? undefined, budget: body.data.budget === true } satisfies Identity);
    await this.#plan();
    this.#watch(hatchling);
    if (first) this.#log("note", `Provisioned: ${hatchling.job}`);
    await decideThinking(this.#core);
    return json({ ok: true, created: first, state: stateOf(this.#core) });
  }

  async #adopt(hatchling: Hatchling): Promise<void> {
    const identity = this.#core.identity();
    if (JSON.stringify(identity.hatchling) === JSON.stringify(hatchling)) return;
    setMeta(this.#sql, "identity", { ...identity, hatchling });
    if (JSON.stringify(routinesOf(identity.hatchling)) !== JSON.stringify(routinesOf(hatchling))) await this.#plan();
    this.#watch(hatchling);
  }

  /**
   * Tells the Hub which app events this file waits for (plan/41-app-events.md), when that changed, and each time
   * while it waits for any, so one that could not be made at its source is tried again. The Hub keeps the source in step.
   */
  #watch(hatchling: Hatchling | null): void {
    const wants = hatchling ? appTriggersOf(hatchling).map(wantOf) : [];
    const key = JSON.stringify(wants);
    if (!wants.length && key === (getMeta<string>(this.#sql, "sources.wants") ?? "[]")) return;
    setMeta(this.#sql, "sources.wants", key);
    this.ctx.waitUntil(this.#core.hub().sourceSync(this.#core.id, wants).catch((cause: unknown) => this.#log("error", `App events: ${errorText(cause)}`)));
  }

  /** Something happened in an app, for one of this hatchling's triggers. Called by the Hub, which has checked that it came from the source. */
  async appEvent(trigger: string, event: AppEvent): Promise<AppFired> {
    const identity = this.#identity();
    const found = identity ? appTriggerOf(identity.hatchling, trigger) : null;
    if (!found) return { ok: true, run: null, reason: "unknown" };
    return fire(this.#core, this.#loop, found, found.trigger.name, `"${found.trigger.name}" happened in an app the owner connected.`, event.data);
  }

  // The machine's side. Called by the worker's outbound handler, which knows which machine is asking.

  reach(): { internet: Scope["internet"] } | null {
    const identity = this.#identity();
    return identity ? { internet: identity.hatchling.scope.internet } : null;
  }

  modelGate(): { ok: true } | { ok: false; text: string } {
    return this.#identity() ? this.#loop.gate() : { ok: false, text: "not provisioned" };
  }

  async spend(tokens: number): Promise<void> {
    if (this.#identity()) await this.#loop.spend(tokens);
  }

  async propose(input: unknown): Promise<Proposed> {
    return this.#identity() ? propose(this.#core, input) : { ok: false, errors: ["not provisioned"] };
  }

  askApproval(action: string, detail: string): Approval | { error: string } {
    const card = this.#identity() ? askApproval(this.#core, action, detail) : { error: "not provisioned" };
    if ("id" in card && card.status === "waiting") {
      const hub = this.#core.hub();
      this.ctx.waitUntil(hub.nudge({ type: "approval", hatchling: this.#core.id, id: card.id }));
      // The owner may be away from the Mac: the card also goes to their main channel, with its answers numbered.
      this.ctx.waitUntil(hub.channelApproval(this.#core.id, assistantName(this.#identity()?.hatchling), card));
    }
    return card;
  }

  /** A run acting in an app the owner signed in to: plan/43-app-actions.md. */
  async app(body: AppAsk): Promise<AppAnswer> {
    return this.#identity() ? appCall(this.#core, (action, detail) => this.askApproval(action, detail), body) : { ok: false, error: "not provisioned" };
  }

  /** A run paying at a shop: plan/44-wallet.md. */
  async pay(body: PayAsk): Promise<PayAnswer> {
    return this.#identity() ? payCall(this.#core, (action, detail) => this.askApproval(action, detail), body) : { ok: false, error: "not provisioned" };
  }

  /** A run signing in to a site with the session the owner saved: plan/47-logins.md. */
  async login(body: LoginAsk): Promise<LoginAnswer> {
    return this.#identity() ? loginCall(this.#core, { ask: (action, detail) => this.askApproval(action, detail) }, body) : { ok: false, error: "not provisioned" };
  }

  // The owner's chat. Called by the Hub, which has checked that the message came from the paired chat.

  /** A message the local half did not take. It becomes a run; the run's last words are the reply. */
  async chat(channel: ChannelName, text: string, spoken = false, request?: string, conversation?: string): Promise<ChatBegun> {
    return this.#identity() ? beginChat(this.#core, this.#loop, channel, [text], spoken, request, conversation) : { ok: false, reason: "not-provisioned" };
  }

  /** An approval answered in the chat, by its button or its number. The same store the app writes to. */
  decideApproval(id: string, decision: Decision, remark = ""): Decided {
    const result = decide(this.#sql, id, decision, new Date(), remark);
    if (!result.ok) return { ok: false, reason: result.reason };
    this.#log("approval", `${decision} (from the chat): ${result.approval.action}${result.approval.remark ? `. The owner added: ${result.approval.remark}` : ""}`, result.approval.run);
    return { ok: true, action: result.approval.action };
  }

  /** A run asks to message someone the owner added. The Hub keeps the people and asks the owner. */
  async message(to: string, text: string): Promise<MessageAsked> {
    const identity = this.#identity();
    if (!identity) return { ok: false, error: "not provisioned" };
    if (!to.trim() || !text.trim()) return { ok: false, error: "to and text: say who and what" };
    const run = activeRun(this.#sql);
    if (!run) return { ok: false, error: "No active helper run" };
    const operation = "ms_" + (await deriveKey(run.id, "send", { helper: this.#core.id, to, text })).slice(2);
    setMeta(this.#sql, "send:" + operation, { run: run.id, to, text, outcome: "unknown" });
    const asked = await this.#core.hub().message({ operation, hatchling: this.#core.id, by: identity.hatchling.name ?? undefined, to: to.slice(0, 60), text: text.slice(0, 4000) });
    if (asked.ok) setMeta(this.#sql, "send:" + operation, { run: run.id, to, text, outcome: asked.status });
    this.#log("note", asked.ok ? `Message to ${to}: ${asked.status}` : `Message to ${to} refused: ${asked.error}`, activeRun(this.#sql)?.id ?? null);
    return asked;
  }

  /** A run asks to ring the owner's phone, with one line to say when they pick up: plan/40-calls.md. */
  async ring(text: string): Promise<CallRung> {
    const identity = this.#identity();
    if (!identity) return { ok: false, error: "not provisioned" };
    if (!text.trim()) return { ok: false, error: "text: say what to tell them" };
    const rung = await this.#core.hub().callRing({ hatchling: this.#core.id, by: identity.hatchling.name?.slice(0, 60) ?? undefined, text: text.trim().slice(0, 600) });
    this.#log("note", rung.ok ? "Rang the owner" : `Call to the owner refused: ${rung.error}`, activeRun(this.#sql)?.id ?? null);
    return rung;
  }

  /** The name the owner gave it, for the voice on a call. */
  hatchlingName(): string | null {
    return this.#identity()?.hatchling.name ?? null;
  }

  /** A chat run telling the owner something before it is done. */
  async say(text: string): Promise<{ ok: boolean; error?: string }> {
    return this.#identity() ? sayNow(this.#core, text) : { ok: false, error: "not provisioned" };
  }

  approvalStatus(id: string): Approval | null {
    return approvalStatus(this.#core, id);
  }

  remember(text: string): { ok: boolean } {
    return remember(this.#core, text);
  }

  async supervise(op: string, name: string, command: string): Promise<{ ok: boolean; error?: string; programs: Supervised[] }> {
    return supervise(this.#core, op, name, command);
  }

  /** A page visit, or a host the allow list refused. */
  seen(kind: "visit" | "error", text: string): void {
    if (kind === "error") {
      if (this.#blocked.has(text)) return;
      this.#blocked.add(text);
    }
    this.#log(kind, text, activeRun(this.#sql)?.id ?? null);
  }

  // Scheduled callbacks. Each is short: long work is detached and watched from the next tick.

  /** A routine's time came. Without a routine named (a schedule queued before routines), the first one. */
  async scheduledRun(payload?: { routine?: string; due?: string } | null): Promise<void> {
    const identity = this.#identity();
    if (!identity) return;
    const routines = routinesOf(identity.hatchling);
    const routine = payload?.routine ? routines.find((r) => r.id === payload.routine) : routines[0];
    if (routine) {
      const due = payload?.due ?? new Date().toISOString();
      const reason = routine.paused ? "Paused" : teaching(this.#core) ? "Being taught" : undefined;
      const fresh = enqueue(this.#sql, `due:${routine.id}:${due}`, "schedule", { routine: routine.id, due, zone: identity.tz, task: routineTask(routine) }, reason);
      if (fresh) {
        const records = Object.values(readDigest(this.#sql)?.extract ?? {}).flat();
        const revisions = Object.fromEntries(records.filter(r => typeof r.updatedAt === "string" && r.updatedAt <= due).map(r => [r.id,r.updatedAt]));
        putBlob(this.#sql, "baseline:due:" + routine.id + ":" + due, JSON.stringify(revisions));
        setMeta(this.#sql, `routine.${routine.id}`, due);
        if (reason) this.#log("note", `Skipped "${routine.name}": ${reason}`);
      }
    }
    await this.#plan(routine?.id);
    await drainWork(this.#core, this.#loop);
  }

  async tickRun(_payload: unknown, fired?: Fired): Promise<void> {
    if (this.#mine("tickRun", fired)) await this.#loop.tick();
  }

  /** While the machine is up: snapshot every 15 minutes, and save and stop it once it has been idle. */
  async housekeep(_payload: unknown, fired?: Fired): Promise<void> {
    const { machine } = this.#core;
    if (!this.#mine("housekeep", fired) || !machine.running) return;
    const now = new Date();
    for (const card of expireApprovals(this.#sql, now)) this.#log("approval", `Expired unanswered: ${card.action}`, card.run);
    await machine.keepAwake();
    if (!activeRun(this.#sql)) {
      if (this.#watched()) machine.touch();
      else if (machine.idleFor(now) >= IDLE_MS) {
        this.#core.background(async () => {
          if (await machine.sleep()) this.#log("note", "Machine idle: saved and asleep");
          else await this.#after(HOUSEKEEP_SECONDS, "housekeep");
        });
        return;
      }
    }
    if (machine.snapshotDue(now)) this.#core.background(async () => void (await machine.snapshot()));
    await this.#after(HOUSEKEEP_SECONDS, "housekeep");
  }

  async selfDestruct(): Promise<void> {
    // Whatever it waited for in apps is no longer watched for.
    await this.#core.hub().sourceSync(this.#core.id, []).catch(() => undefined);
    await this.destroy();
  }

  /** Someone has the screen or a terminal open. */
  #watched(): boolean {
    return this.#screen.watchers + this.#shell.open > 0;
  }

  #identity(): Identity | null {
    return getMeta<Identity>(this.#sql, "identity");
  }

  #log(kind: ActivityEntry["kind"], text: string, run: string | null = null): void {
    logActivity(this.#sql, { run, kind, text }, new Date());
  }

  /** Replaces the pending scheduled runs with the next one of each routine, due in the owner's time zone. */
  async #plan(only?: string): Promise<void> {
    const { hatchling, tz } = this.#core.identity();
    for (const pending of await this.listSchedules()) if (pending.callback === "scheduledRun" && (!only || (pending.payload as {routine?: string})?.routine === only)) await this.cancelSchedule(pending.id);
    const now = new Date();
    let soonest: Date | null = null;
    for (const routine of routinesOf(hatchling)) {
      // A "once" counts from when it was made or last ran here, so it never fires twice.
      const since = new Date(getMeta<string>(this.#sql, `routine.${routine.id}`) ?? now.toISOString());
      if (!getMeta(this.#sql, `routine.${routine.id}`)) setMeta(this.#sql, `routine.${routine.id}`, since.toISOString());
      const due = routine.when.flatMap((t) => (t.kind === "time" ? [nextRun(t.every, since, tz)] : [])).filter((d): d is Date => !!d && d > since);
      if (!due.length) continue;
      const next = new Date(Math.min(...due.map((d) => d.getTime())));
      if (!only || routine.id === only) await this.schedule(next > now ? next : new Date(now.getTime()+1000), "scheduledRun", { routine: routine.id, due: next.toISOString() });
      if (!soonest || next < soonest) soonest = next;
    }
    setMeta(this.#sql, "nextRun", soonest ? soonest.toISOString() : null);
  }

  /** Queues a self-repeating callback once. A second ask while one is pending does nothing. */
  async #after(seconds: number, callback: Chain): Promise<void> {
    const pending = getMeta<{ id: string; due: number }>(this.#sql, `chain.${callback}`);
    if (pending && pending.due > Date.now() - 60_000) return;
    const queued = await this.schedule(seconds, callback);
    setMeta(this.#sql, `chain.${callback}`, { id: queued.id, due: Date.now() + seconds * 1000 });
  }

  /** False for a stray firing left over from an earlier chain; it ends there. */
  #mine(callback: Chain, fired?: Fired): boolean {
    const pending = getMeta<{ id: string }>(this.#sql, `chain.${callback}`);
    if (pending && fired && pending.id !== fired.id) return false;
    this.#sql.exec(`DELETE FROM meta WHERE k = ?`, `chain.${callback}`);
    return true;
  }
}
