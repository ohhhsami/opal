// A run: wake the machine, start the agent inside it, watch it from short ticks, save, sleep.
// The agent process is detached and the ticks are stored schedules, so a run survives the object leaving memory.
import { assistantName, modelAccessPrompt, newId, otherCards, type CloudAgent, type People, type SiteProblem } from "@egg/schema";
import { readApps } from "./app-access.ts";
import { screenFinished, screenStatus, siteChallenge } from "./site-challenge.ts";
import { systemFinding, type Core } from "../core.ts";
import { errorText } from "../http.ts";
import { BIN, EGG_DIR } from "../machine/env.ts";
import { listLibrary } from "../machine/library.ts";
import { decideThinking, findSignIns } from "../machine/sign-in.ts";
import { lessonsOf, writeLessons } from "../machine/teach.ts";
import { expireApprovals, expireForRun } from "../store/approvals.ts";
import { digestInfo, readDigest } from "../store/digest.ts";
import { rejections } from "../store/inbox.ts";
import {
  activeRun, addTokens, budgetStopText, canStart, dayOf, endRun, getRun, markBudgetHit, markFinishing, setAnswer, setRun, startRun, tokensLeft,
  type Run, type Trigger,
} from "../store/runs.ts";
import { workFor } from "./work-queue.ts";
import { getBlob, putBlob, getMeta, setMeta } from "../store/sql.ts";
import { brief, rules } from "./brief.ts";
import { parseStream, wholeLines, type Result } from "./stream-json.ts";
import { hasOutput, localOutcome, queueRoutineAnswer } from "./delivery.ts";
import { safeKey } from "../routes.ts";
import { cardLine } from "../wallet/wallet.ts";
import { forgetLogins, openBoundSites } from "../inside-login.ts";
import { closePays } from "../inside-pay.ts";

const TICK_SECONDS = 10;
const HOUSEKEEP_SECONDS = 300;
const RUN_LIMIT_MS = 60 * 60_000;
const READ_BYTES = 256 * 1024;
const runDir = (id: string): string => `${EGG_DIR}/runs/${id}`;

export type Begun = { run: string } | { run: null; reason: "over-budget" | "busy" };

export class RunLoop {
  readonly #core: Core;
  #launching: string | null = null;
  #wrapping: string | null = null;

  constructor(core: Core) {
    this.#core = core;
  }

  /** Starts a run now. One at a time. A busy helper cannot accept a different task. */
  async begin(trigger: Trigger, task: string | null, accepted?: (run: string) => void, operation?: string, scope?: string): Promise<Begun> {
    const { sql } = this.#core;
    const { hatchling, budget: on } = this.#core.identity();
    const now = new Date();
    const check = canStart(sql, on ? hatchling.budget : null, now, trigger);
    if (!check.ok) {
      if (check.reason === "busy") {
        this.#core.log("note", "The helper is busy. The new task did not start.");
        return { run: null, reason: "busy" };
      }
      markBudgetHit(sql, now);
      this.#core.log("note", check.text);
      // One finding a day, however many runs are refused.
      this.#core.append(systemFinding(newId("run"), `k_budget_${dayOf(now)}`, "Budget reached", check.text, "A run was due but today's budget is spent"));
      return { run: null, reason: "over-budget" };
    }
    const id = operation ?? newId("run");
    startRun(sql, { id, trigger, task: task?.slice(0, 12_000) ?? null, base_commit: digestInfo(sql)?.commit ?? null, scope: scope ?? null }, now);
    accepted?.(id);
    this.#core.log("note", `Run started (${trigger})`, id);
    await this.#core.after(TICK_SECONDS, "tickRun");
    await this.#core.after(HOUSEKEEP_SECONDS, "housekeep");
    this.#launch(id);
    return { run: id };
  }

  /** Called every few seconds while a run is going. Short by design: a schedule callback must not block the object. */
  async tick(): Promise<void> {
    const run = activeRun(this.#core.sql);
    if (!run) return;
    try {
      await this.#step(run);
    } catch (cause) {
      this.#core.log("error", `Run check failed: ${errorText(cause)}`, run.id);
    }
    if (activeRun(this.#core.sql)) await this.#core.after(TICK_SECONDS, "tickRun");
  }

  async stop(reason: string): Promise<boolean> {
    const run = activeRun(this.#core.sql);
    if (!run || run.status === "finishing") return false;
    await this.#kill(run, `stopped: ${reason}`);
    return true;
  }

  /** May the run make another model call? */
  gate(): { ok: true } | { ok: false; text: string } {
    const { sql } = this.#core;
    const run = activeRun(sql);
    if (!run || run.status !== "running") return { ok: false, text: "No run is going. Model calls are only made inside a run." };
    const { hatchling: { budget }, budget: on } = this.#core.identity();
    if (!on) return { ok: true };
    return tokensLeft(sql, run.id, budget) > 0 ? { ok: true } : { ok: false, text: budgetStopText(budget, run.tokens) };
  }

  /** Counts tokens against the run. With Budget on, reaching it stops the run and says so. */
  async spend(tokens: number): Promise<void> {
    const { sql } = this.#core;
    const run = activeRun(sql);
    if (!run) return;
    const { hatchling: { budget }, budget: on } = this.#core.identity();
    const spent = addTokens(sql, run.id, tokens, budget);
    if (!on || !spent.over || run.status !== "running") return;
    markBudgetHit(sql, new Date());
    await this.#kill(run, `stopped: ${budgetStopText(budget, spent.tokens)}`);
  }

  #launch(id: string): void {
    if (this.#launching === id) return;
    this.#launching = id;
    this.#core.background(async () => {
      try {
        await this.#start(id);
      } catch (cause) {
        this.#end(id, `error: ${errorText(cause)}`);
      } finally {
        this.#launching = null;
      }
    });
  }

  async #start(id: string): Promise<void> {
    const { sql, machine } = this.#core;
    const { hatchling, model, agent: chosen } = this.#core.identity();
    const run = getRun(sql, id);
    if (run?.status !== "starting") return;
    const resuming = !!siteChallenge(sql, id);
    if (!resuming) setRun(sql, id, { attempts: run.attempts + 1 });
    await machine.wake();
    // A run cut short may have left a site signed in, or a card typed in part: plan/47-logins.md, plan/44-wallet.md.
    await closePays(this.#core).catch((cause) => this.#core.log("error", errorText(cause), id));
    // Never start a new task in a browser still carrying a previous account's session.
    if (!resuming) await forgetLogins(this.#core);
    const browser = hatchling.scope.internet !== false;
    await this.#brief(run, browser);
    // The run may have been stopped while the machine was waking.
    if (getRun(sql, id)?.status !== "starting") return;
    // open: browser and web search. listed: browser, on the allowed hosts only. offline: neither.
    const reach = hatchling.scope.internet === true ? "open" : browser ? "listed" : "offline";
    if (this.#core.identity().access !== "key") await findSignIns(this.#core);
    const { agent, by } = await decideThinking(this.#core);
    if (by === "nothing") throw new Error("Model access needed. " + modelAccessPrompt(assistantName(hatchling), { agent, access: this.#core.identity().access ?? "subscription" }));
    // A helper's very first browser action should see the same account as Apps (E7, E9).
    if (getRun(sql, id)?.status !== "starting") return;
    if (!await openBoundSites(this.#core, id)) return;
    if (getRun(sql, id)?.status !== "starting") return;
    setMeta(sql, "run.agent", agent);
    setMeta(sql, "run.auth", { id, by });
    // Each provider has its own model names, so a model chosen for one agent is not handed to the other.
    const named = agent === (chosen ?? "claude") ? model : agent === "claude" ? this.#core.env.EGG_MODEL : "";
    const code = await machine.detach([`${BIN}/egg-run`, id, named, reach, agent, by]);
    if (code !== 0) throw new Error(`The agent did not start (exit ${code})`);
    setRun(sql, id, { status: "running" });
  }

  /** Puts what the run may know into the machine: the digest, the rules and the task. */
  async #brief(run: Run, browser: boolean): Promise<void> {
    const { sql, machine, env } = this.#core;
    const { hatchling } = this.#core.identity();
    const digest = readDigest(sql);
    const files: Record<string, string> = {};
    if (digest) {
      for (const [path, content] of Object.entries(digest.definition)) if (safeKey(path)) files[`definition/${path}`] = content;
      files["extract.json"] = JSON.stringify(digest.extract, null, 1);
      files["notes.md"] = digest.notes;
      files["hatchling.json"] = JSON.stringify(hatchling, null, 2);
    }
    if (run.trigger === "schedule") {
      const records = Object.values(digest?.extract ?? {}).flat();
      const work = workFor(sql, run.id);
      const baseline = work && getBlob(sql, "baseline:" + work.id);
      putBlob(sql, `revisions:${run.id}`, baseline ?? JSON.stringify(Object.fromEntries(records.filter(r => typeof r.updatedAt === "string").map(r => [r.id, r.updatedAt]))));
    }
    const dir = runDir(run.id);
    await machine.run(["mkdir", "-p", dir]);
    await machine.write(`${EGG_DIR}/digest.json`, JSON.stringify(files));
    await machine.run([`${BIN}/egg-unpack`, `${EGG_DIR}/digest.json`, `${EGG_DIR}/digest`]);
    const vault = browser ? await this.#core.hub().listSecrets() : [];
    // People it may message: only those who can be reached now.
    const known: People | null = await this.#core.hub().people().catch(() => null);
    const people = known?.contacts.filter((c) => !!c.address).map((c) => c.name) ?? [];
    if (browser) await writeLessons(machine, lessonsOf(hatchling));
    // Memory lines naming a card the site keeps are left out: the run sees only the wallet's (plan/44-wallet.md).
    const cards = await (async () => (await this.#core.hub().wallet()).cards)().catch(() => []);
    const memory = (getMeta<string>(sql, "memory") ?? "").split("\n").filter((l) => !otherCards(l, cards).length).join("\n");
    await machine.write(`${dir}/rules.md`, rules(hatchling));
    await machine.write(`${dir}/brief.md`, brief({
      hatchling, run: run.id, task: run.task, now: new Date(), digest: digestInfo(sql), rejections: rejections(sql),
      memory, vault, budget: this.#core.identity().budget === true, people,
      phone: await (async () => (await this.#core.hub().channel("call")).paired)().catch(() => false),
      access: await readApps(this.#core, run, true),
      wallet: cards.map(cardLine),
    }));
  }

  async #step(run: Run): Promise<void> {
    const { sql, machine } = this.#core;
    const now = new Date();
    if (run.status === "starting") {
      // Still starting in this object's memory: wait. Otherwise the object was restarted mid-start: try once more.
      if (this.#launching === run.id) return;
      const screen = siteChallenge(sql, run.id);
      if (screen) {
        expireApprovals(sql, now);
        const status = screenStatus(sql, run.id);
        if (status === "deny" || status === "expired") {
          setMeta(sql, "apps.problem." + run.id, { site: screen.site, reason: "incomplete" } satisfies SiteProblem);
          return this.#end(run.id, "stopped: Website sign-in was not completed.");
        }
        if (!machine.running) return this.#end(run.id, "error: The sign-in screen is no longer available.");
        if (status === "once") return this.#launch(run.id);
        if (status !== "waiting") return this.#end(run.id, "stopped: Website sign-in was not completed.");
        await machine.keepAwake();
        machine.touch();
        return;
      }
      if (run.attempts >= 2) return this.#end(run.id, "error: the machine did not start");
      return this.#launch(run.id);
    }
    if (run.status === "finishing") return this.#wrap(run.id);
    if (!machine.running) return this.#end(run.id, "error: the machine stopped during the run");
    await machine.keepAwake();
    machine.touch();
    for (const card of expireApprovals(sql, now)) {
      this.#core.log("approval", `Expired unanswered: ${card.action}`, card.run);
      if (card.run === run.id) return this.#kill(run, `stopped: nobody answered the approval "${card.action}"`);
    }
    const result = await this.#readLog(run);
    const exit = (await machine.sh(`cat ${runDir(run.id)}/exit 2>/dev/null`)).out.trim();
    if (exit !== "") {
      // Drain more than one page across ticks. A previous run's answer is never evidence for this one.
      const current = getRun(sql, run.id)!;
      await this.#readLog(current);
      if (getRun(sql, run.id)!.log_offset > current.log_offset) return;
      const saved = getMeta<Result & { run: string }>(sql, "run.result");
      const last = result ?? (saved?.run === run.id ? saved : null);
      if (exit === "0" && !last) return this.#end(run.id, "failed: The agent returned no final result.");
      if (exit === "0" && last?.ok && !last.text.trim() && !hasOutput(sql, run.id)) return this.#end(run.id, "failed: The agent returned no answer or proposal.");
      const auth = getMeta<{ id: string; by: string }>(sql, "run.auth");
      const agent = getMeta<CloudAgent>(sql, "run.agent");
      const said = agent === "codex" && last?.ok === false && /^quota exceeded\b/i.test(last.text) && auth?.id === run.id
        ? (auth.by === "key" ? "The OpenAI API key in Opal Settings has reached its quota." : "The ChatGPT account signed in on this helper’s computer has reached its quota.")
        : last?.text.slice(0, 300) ?? "";
      return this.#end(run.id, exit === "0" && last?.ok !== false ? `done: ${said || "finished"}` : `failed: ${said || `the agent exited with code ${exit}`}`);
    }
    if (now.getTime() - Date.parse(run.at) > RUN_LIMIT_MS) return this.#kill(run, "stopped: the run passed its one hour limit");
  }

  /** Reads what the agent wrote since the last tick into the activity log. */
  async #readLog(run: Run): Promise<Result | null> {
    const { sql, machine } = this.#core;
    const bytes = await machine.bytes(["bash", "-c", `tail -c +${run.log_offset + 1} ${runDir(run.id)}/stream.jsonl 2>/dev/null | head -c ${READ_BYTES}`]);
    if (bytes.length === 0) return null;
    const lines = wholeLines(bytes);
    // A single line longer than one read is skipped rather than waited for forever.
    const used = lines.used || (bytes.length >= READ_BYTES ? bytes.length : 0);
    if (!used) return null;
    const agent = getMeta<CloudAgent>(sql, "run.agent") ?? this.#core.identity().agent ?? "claude";
    const parsed = parseStream(lines.text, agent, run.answer ?? "");
    // Codex can emit its final message one tick before the turn-completed event.
    if (agent === "codex" && !parsed.result) {
      const last = parsed.entries.findLast((entry) => entry.kind === "note");
      if (last) setAnswer(sql, run.id, last.text);
    }
    for (const entry of parsed.entries) this.#core.log(entry.kind, entry.text, run.id);
    setRun(sql, run.id, { log_offset: run.log_offset + used });
    if (parsed.result) { setMeta(sql, "run.result", { ...parsed.result, run: run.id }); setAnswer(sql, run.id, parsed.result.text); }
    return parsed.result;
  }

  async #kill(run: Run, outcome: string): Promise<void> {
    const { machine } = this.#core;
    if (machine.running && run.status === "running") {
      const pid = `$(cat ${runDir(run.id)}/pid 2>/dev/null)`;
      await machine.sh(`kill -TERM -- -${pid} 2>/dev/null; sleep 2; kill -KILL -- -${pid} 2>/dev/null; true`).catch(() => undefined);
    }
    this.#end(run.id, outcome);
  }

  #end(id: string, outcome: string): void {
    markFinishing(this.#core.sql, id, outcome);
    this.#wrap(id);
  }

  #wrap(id: string): void {
    if (this.#wrapping === id) return;
    this.#wrapping = id;
    this.#core.background(async () => {
      try {
        await this.#wrapUp(id);
      } catch (cause) {
        this.#core.log("error", `Delivery will retry: ${errorText(cause)}`, id);
      } finally {
        this.#wrapping = null;
      }
    });
  }

  /** After the work: report a run that did not finish, save the machine, and let it sleep. */
  async #wrapUp(id: string): Promise<void> {
    const { sql, machine } = this.#core;
    const run = getRun(sql, id);
    if (run?.status !== "finishing") return;
    const outcome = run.outcome ?? "done";
    if (outcome.startsWith("done")) await queueRoutineAnswer(this.#core, run);
    expireForRun(sql, id);
    screenFinished(sql, id);
    if (!outcome.startsWith("done")) {
      this.#core.append(systemFinding(id, `k_end_${id}`, outcome.startsWith("stopped") ? "Run stopped" : "Run failed", outcome.slice(0, 1200), "The run did not finish"));
    }
    // A card typed only in part was not paid with: plan/44-wallet.md.
    await closePays(this.#core).catch((cause) => this.#core.log("error", errorText(cause), id));
    try {
      if (machine.running) {
        // Remove inherited sessions before saving this machine (E9).
        await forgetLogins(this.#core);
        await listLibrary(machine, sql);
        // A scheduled run nobody is watching sleeps at once. Otherwise the machine idles and housekeeping puts it to sleep.
        if (run.trigger !== "schedule" || this.#core.watched()) await machine.save();
        else if (await machine.sleep()) this.#core.log("note", "Machine saved and asleep", id);
      }
    } catch (cause) {
      this.#core.log("error", `Saving the machine failed: ${errorText(cause)}`, id);
    }
    endRun(sql, id, new Date());
    this.#core.log(outcome.startsWith("done") ? "note" : "error", `Run ended. ${localOutcome(sql, run) ?? outcome} (${getRun(sql, id)?.tokens ?? 0} tokens)`, id);
    await this.#core.ended(getRun(sql, id)!).catch((cause) => this.#core.log("error", `After the run: ${errorText(cause)}`, id));
  }
}
