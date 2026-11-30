// Everything that runs around one open egg, wired together.
import type { BubbleAttachment, Hatchling, Proposal } from "@egg/schema";
import { Errands } from "./cloud/errands.ts";
import { InStep } from "./cloud/in-step.ts";
import { WorkingComputers } from "./cloud/working.ts";
import { LocalHalf } from "./cloud/local-half.ts";
import { Phone } from "./cloud/phone.ts";
import { type Keys, loadKeys, loadSettings, type Settings } from "./config.ts";
import type { Egg } from "./egg.ts";
import { Growth } from "./growth/review.ts";
import { ensureMerges } from "./hatchlings/grow.ts";
import { Keepers } from "./hatchlings/keepers.ts";
import { Proposals } from "./hatchlings/proposals.ts";
import { Withdraw } from "./hatchlings/withdraw.ts";
import { Pins } from "./pins.ts";
import { Scheduler } from "./hatchlings/scheduler.ts";
import { Stork } from "./hatchlings/stork.ts";
import { type Judge, noJudge, openaiJudge } from "./judges/index.ts";
import { AcpDriver } from "./runs/acp.ts";
import { ClaudeDriver } from "./runs/claude.ts";
import { codexDriver } from "./runs/codex.ts";
import type { AgentDriver } from "./runs/driver.ts";
import { FakeDriver } from "./runs/fake.ts";
import { byWords, type Decision, whileBusy } from "./runs/busy.ts";
import { turnEffort } from "./runs/effort.ts";
import { Runs, type StartInput } from "./runs/runner.ts";
import { speak } from "./speak.ts";
import { Spend } from "./spend/ledger.ts";
import { Stage } from "./stage.ts";
import { Talks } from "./talks.ts";

export class Services {
  readonly egg: Egg;
  settings: Settings;
  keys: Keys;
  /** How the daemon reaches the web for itself: a test passes its own. */
  readonly fetcher: typeof fetch;
  driver: AgentDriver;
  private readonly driverProvided: boolean;
  judge: Judge;
  readonly stage: Stage;
  readonly proposals: Proposals;
  readonly stork: Stork;
  readonly keepers: Keepers;
  readonly runs: Runs;
  readonly scheduler: Scheduler;
  readonly growth: Growth;
  readonly talks: Talks;
  readonly cloud: LocalHalf;
  /** Tasks a local half handed its cloud half, waiting for their answers. */
  readonly errands: Errands;
  /** Keeps cloud halves in step with the egg and with the owner's decisions. */
  readonly inStep: InStep;
  /** Which cloud computers are at work now: the room gives each a TV. */
  readonly working: WorkingComputers;
  readonly phone: Phone;
  /** False under test, where the cloud is a stand-in and no socket should be opened to it. */
  private readonly live: boolean;
  readonly spend: Spend;
  readonly pins: Pins;
  readonly withdraw: Withdraw;
  onDecision?: (p: Proposal, accepted: boolean, comment?: string) => void;

  constructor(egg: Egg, options: { driver?: AgentDriver; settings?: Settings; keys?: Keys; fetcher?: typeof fetch } = {}) {
    this.egg = egg;
    this.settings = options.settings ?? loadSettings();
    this.keys = options.keys ?? loadKeys();
    this.fetcher = options.fetcher ?? fetch;
    this.driverProvided = !!options.driver;
    this.driver = options.driver ?? Services.driverFor(this.settings);
    this.judge = this.makeJudge();
    this.spend = new Spend(egg.db);
    this.stage = new Stage(egg);
    // A taken offer is a turn the user gave with one click: the hatchling that offered does the work.
    this.stage.onOffer = (hatchling, task) => {
      if (!this.egg.definition.hatchlings[hatchling]) return;
      void this.runs.start({ hatchling, request: task, origin: "chat", extra: "The user took your offer with one click: build it now, no plan card and no further question unless it changes or removes existing data." })
        .catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
    };
    this.proposals = new Proposals(this);
    this.stork = new Stork(this);
    this.keepers = new Keepers(this);
    this.runs = new Runs(this);
    this.scheduler = new Scheduler(this);
    this.growth = new Growth(this);
    this.talks = new Talks(this);
    this.pins = new Pins(this);
    this.withdraw = new Withdraw(this);
    // A hatchling hatches the first time it does anything: says something, draws a card, starts a run.
    egg.stream.subscribe((ev) => {
      const id = ev.type === "bubble" ? (ev.bubble.who === "hatchling" ? ev.bubble.hatchling ?? "h_first" : null) : ev.type === "card" ? ev.card.by ?? "h_first" : ev.type === "run" && ev.event.type === "status" && ev.event.status === "running" ? ev.hatchling : null;
      if (id) this.hatch(id);
      // A module that gets its first collection gets a keeper.
      if (ev.type === "definition") queueMicrotask(() => { this.keepers.ensure(); ensureMerges(this); this.inStep.changed("all"); void this.inStep.reconcile().catch(() => undefined); });
      if (ev.type === "data") { this.scheduler.noteData(ev.actor, ev.upserts); this.inStep.changed(ev.removed.length ? "all" : [...new Set(ev.upserts.map((r) => r.collection))]); }
    });
    this.cloud = new LocalHalf(this, options.fetcher);
    this.errands = new Errands(this);
    this.inStep = new InStep(this);
    this.working = new WorkingComputers(this);
    queueMicrotask(() => void this.inStep.reconcile().catch(() => undefined));
    this.errands.watch();
    this.phone = new Phone(this);
    this.live = !options.fetcher;
  }

  /** The judge is always paid for by a key, and looks after no module in particular. */
  private makeJudge(): Judge {
    const key = this.keys.judge || this.keys.openai;
    return key ? openaiJudge(key, this.settings.models.judge, (u) => this.spend.add({ kind: "check", billed: "key", ...u })) : noJudge;
  }

  static driverFor(settings: Settings): AgentDriver {
    if (settings.agent === "codex") return codexDriver(settings.acpCommand);
    if (settings.agent === "acp") return new AcpDriver(settings.acpCommand);
    return settings.agent === "fake" ? new FakeDriver() : new ClaudeDriver();
  }

  private hatching = new Set<string>();
  /** A hatchling is an egg until it first does something. Then it is reviewed, which makes it hatched. */
  hatch(id: string): void {
    const h = this.egg.definition.hatchlings[id];
    if (!h || this.hatching.has(id) || this.growth.get(id)) return;
    this.hatching.add(id);
    void this.growth.review({ id, name: h.name ?? "Hatchling", kind: "hatchling" }, "first activity").catch(() => undefined).finally(() => this.hatching.delete(id));
  }

  reconfigure(): void {
    this.settings = loadSettings();
    this.keys = loadKeys();
    if (!this.driverProvided) { void this.driver.close?.(); this.driver = Services.driverFor(this.settings); }
    this.judge = this.makeJudge();
    // Keys and the choice of agent live in the app. Whenever they change, the cloud is told.
    void this.cloud.sync().catch((e: Error) => this.egg.stream.emit({ type: "notice", text: `Cloud: ${e.message.slice(0, 120)}` }));
  }

  /** Bubbles for the short part, cards for the rest. */
  speak(text: string, hatchling: string, run?: string, talk?: string, topic?: string): void { speak(this.stage, text, hatchling, run, talk, topic); }

  afterBuild(h: Hatchling, _run: string, _input: StartInput): void {
    if (h.kind === "first" || h.kind === "analyst") this.scheduler.afterBuild();
  }

  /**
   * A typed or spoken turn for a hatchling's thinker. `heard` is set when the user spoke over its reply: what of
   * the reply they had been shown. While the hatchling is working, it decides what the words are (`runs/busy.ts`):
   * more for one piece of work, which takes them in; more for work finished earlier, picked up again in its own memory;
   * or something new beside it, first, or in its place.
   * `quiet` is for words already in the thread. Resolves once the words have reached their run.
   */
  async turn(text: string, hatchling = "h_first", context?: string, heard?: string, quiet = false, attachments: BubbleAttachment[] = []): Promise<void> {
    const talk = hatchling === "h_first" ? undefined : this.talks.helper(hatchling);
    // The same words again a moment later are one turn heard twice, not a second request.
    if (!quiet && !attachments.length && this.stage.echo(text, talk)) return;
    const read = heard?.replace(/<canvas[\s\S]*$/i, "").replace(/```[\s\S]*$/, "").replace(/\s+/g, " ").trim() ?? "";
    const request = text.trim() || "Please inspect the attached files and tell me what you find.";
    const work = this.runs.running(hatchling);
    const front = this.runs.front(hatchling);
    // What was shown of a reply the user spoke over goes into the thread before their words. Otherwise their words show at once.
    const say = () => { if (!quiet) this.stage.bubble("user", text, { talk, attachments: attachments.length ? attachments : undefined }); };
    if (!(front && read)) say();
    // How hard to think is weighed while the words are placed, so it costs no extra wait.
    const last = read || this.lastReply(talk);
    const effort = turnEffort(this.judge, request, last);
    let d: Decision = { how: "stop" };
    const past = this.runs.topics.recent(talk ?? this.stage.thread, hatchling, this.runs.busyTopics(hatchling));
    if (work.length || past.length) {
      d = await whileBusy(this.judge, work, request, heard !== undefined, last, past);
      // Files reach a run only when it starts.
      if (d.how === "steer" && attachments.length) d = { how: "beside" };
      // While its own work is put down there is nothing in flight to end or put down: something new runs beside it.
      if ((d.how === "stop" || d.how === "pause") && this.runs.putDown(hatchling)) d = { how: "beside" };
    }
    if (d.how === "steer") {
      const onFront = d.run === front?.id;
      const note = !onFront || heard === undefined ? "" : read
        ? `They spoke over your reply. It had got this far: "${read.length > 600 ? "… " : ""}${read.slice(-600)}". Do not repeat what they read.`
        : "They spoke over you before any of your reply was shown.";
      if (front && read) { if (onFront) this.speak(`${read.slice(0, 1200)} …`, hatchling, undefined, talk); say(); }
      if (this.runs.steer(d.run, request, note)) return;
      // It was landing its work: the words wait for it, then are weighed again.
      await this.runs.ended(d.run);
      return this.turn(text, hatchling, context, undefined, true, attachments);
    }
    if (d.how === "back") {
      if (front && read) say();
      void this.runs.start({ hatchling, request, origin: "chat", talk, extra: context, busy: "beside", topic: d.topic, attachments, effort: await effort }).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
      return;
    }
    const how = d.how;
    const ends = how === "stop" && !!front;
    const cut = heard === undefined || (front && !ends) ? "" : read
      ? `The user spoke over your last reply and it was stopped. It had got this far: "${read.length > 600 ? "… " : ""}${read.slice(-600)}". Nothing after that was written. Go on from what they say now, and do not repeat what they read.`
      : "The user spoke over you before any of your reply was shown, and it was stopped. Go on from what they say now.";
    // The work these words end is not done. Unless they cancel it, it is still asked for, so nothing said is lost.
    const unfinished = !ends ? "" : byWords(request) === "stop"
      ? `These words stopped your work on "${front.request.slice(0, 400)}" before it was finished.`
      : `Your work on "${front.request.slice(0, 400)}" was not finished when these words came, and has stopped. It is still to do unless they cancel it or ask for something in its place: do it together with what they ask now, and say if part of it is left.`;
    const extra = [context, cut, unfinished, hatchling === "h_first" ? this.growth.commentsFor() : ""].filter(Boolean).join("\n\n");
    // The reply in flight ends first, so none of it arrives after the user's words. What was shown of it stays in the thread.
    // Words that cancel drop what the work was asked; any others carry it to the run that follows.
    const cancels = ends && byWords(request) === "stop";
    if (ends && !cancels) this.runs.requests.carry(front.id);
    if (ends) await this.runs.stop(hatchling, "front", cancels);
    if (front && read) { if (ends) this.speak(`${read.slice(0, 1200)} …`, hatchling, undefined, talk); say(); }
    void this.runs.start({ hatchling, request, origin: "chat", talk, extra: extra || undefined, busy: how, attachments, effort: await effort }).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  /** The last thing a hatchling said in this conversation: what new words may answer. */
  private lastReply(talk?: string): string {
    const row = this.egg.db.get<{ json: string }>("SELECT json FROM stage WHERE kind = 'bubble' AND thread = ? AND json NOT LIKE '%\"who\":\"user\"%' ORDER BY at DESC, rowid DESC LIMIT 1", talk ?? this.stage.thread);
    return row ? (JSON.parse(row.json) as { text?: string }).text ?? "" : "";
  }

  /** The owner asks for a request that is not done to be picked up again, beside whatever else is going on. */
  carryOn(id: string): boolean {
    const r = this.runs.requests.get(id);
    if (!r || r.status === "working" || r.status === "done" || r.status === "dropped") return false;
    if (!this.egg.definition.hatchlings[r.hatchling]) return false;
    const talk = r.hatchling === "h_first" ? undefined : this.talks.helper(r.hatchling);
    void this.runs.start({ hatchling: r.hatchling, request: r.text, origin: "chat", talk, busy: "beside", topic: r.topic ?? undefined, again: r.id, effort: "medium",
      extra: `The user asks you to carry on with this. It was not done${r.note ? `: ${r.note.toLowerCase()}` : ""}. Look at what is already there first, finish it, and say when it is done.` })
      .catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
    return true;
  }

  chat(text: string, hatchling = "h_first", context?: string, heard?: string, attachments: BubbleAttachment[] = []): void {
    void this.turn(text, hatchling, context, heard, false, attachments).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  start(): void { this.scheduler.start(); this.keepers.ensure(); ensureMerges(this); void this.cloud.sync().catch(() => undefined); if (this.live) this.phone.listen(); this.withdraw.listen(); }
  async stop(): Promise<void> { this.errands.stop(); this.inStep.stop(); this.working.stop(); this.scheduler.stop(); this.withdraw.stop(); this.phone.close(); for (const h of new Set(this.runs.running().map((r) => r.hatchling))) await this.runs.stop(h); await this.driver.close?.(); }
}
