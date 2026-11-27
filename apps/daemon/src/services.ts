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
import type { AgentDriver } from "./runs/driver.ts";
import { FakeDriver } from "./runs/fake.ts";
import { whileBusy } from "./runs/busy.ts";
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
    if (settings.agent === "codex") return new AcpDriver(settings.acpCommand ?? "npx -y @agentclientprotocol/codex-acp@2.12.1", "codex");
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
    if (!this.driverProvided) this.driver = Services.driverFor(this.settings);
    this.judge = this.makeJudge();
    // Keys and the choice of agent live in the app. Whenever they change, the cloud is told.
    void this.cloud.sync().catch((e: Error) => this.egg.stream.emit({ type: "notice", text: `Cloud: ${e.message.slice(0, 120)}` }));
  }

  /** Bubbles for the short part, cards for the rest. */
  speak(text: string, hatchling: string, run?: string, talk?: string): void { speak(this.stage, text, hatchling, run, talk); }

  afterBuild(h: Hatchling, _run: string, _input: StartInput): void {
    if (h.kind === "first" || h.kind === "analyst") this.scheduler.afterBuild();
  }

  /**
   * A typed or spoken turn for a hatchling's thinker. `heard` is set when the user spoke over its reply: what of
   * the reply they had been shown. While the hatchling is working, the turn ends that work, puts it down or runs
   * beside it (`runs/busy.ts`). `quiet` is for words already in the thread. Resolves once the turn's run has begun.
   */
  async turn(text: string, hatchling = "h_first", context?: string, heard?: string, quiet = false, attachments: BubbleAttachment[] = []): Promise<void> {
    const talk = hatchling === "h_first" ? undefined : this.talks.helper(hatchling);
    // The same words again a moment later are one turn heard twice, not a second request.
    if (!quiet && !attachments.length && this.stage.echo(text, talk)) return;
    const read = heard?.replace(/<canvas[\s\S]*$/i, "").replace(/```[\s\S]*$/, "").replace(/\s+/g, " ").trim() ?? "";
    const request = text.trim() || "Please inspect the attached files and tell me what you find.";
    const front = this.runs.front(hatchling);
    // What was shown of a reply the user spoke over goes into the thread before their words. Otherwise their words show at once.
    const say = () => { if (!quiet) this.stage.bubble("user", text, { talk, attachments: attachments.length ? attachments : undefined }); };
    if (!(front && read)) say();
    const how = !front ? "stop" : this.runs.putDown(hatchling) ? "beside" : await whileBusy(this.judge, front, request, heard !== undefined);
    const ends = how === "stop" && !!this.runs.front(hatchling);
    const cut = heard === undefined || (front && !ends) ? "" : read
      ? `The user spoke over your last reply and it was stopped. It had got this far: "${read.length > 600 ? "… " : ""}${read.slice(-600)}". Nothing after that was written. Go on from what they say now, and do not repeat what they read.`
      : "The user spoke over you before any of your reply was shown, and it was stopped. Go on from what they say now.";
    const extra = [context, cut, hatchling === "h_first" ? this.growth.commentsFor() : ""].filter(Boolean).join("\n\n");
    // The reply in flight ends first, so none of it arrives after the user's words. What was shown of it stays in the thread.
    if (ends) await this.runs.stop(hatchling, "front");
    if (front && read) { if (ends) this.speak(`${read.slice(0, 1200)} …`, hatchling, undefined, talk); say(); }
    void this.runs.start({ hatchling, request, origin: "chat", talk, extra: extra || undefined, busy: how, attachments }).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  chat(text: string, hatchling = "h_first", context?: string, heard?: string, attachments: BubbleAttachment[] = []): void {
    void this.turn(text, hatchling, context, heard, false, attachments).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  start(): void { this.scheduler.start(); this.keepers.ensure(); ensureMerges(this); void this.cloud.sync().catch(() => undefined); if (this.live) this.phone.listen(); this.withdraw.listen(); }
  async stop(): Promise<void> { this.errands.stop(); this.inStep.stop(); this.working.stop(); this.scheduler.stop(); this.withdraw.stop(); this.phone.close(); for (const h of new Set(this.runs.running().map((r) => r.hatchling))) await this.runs.stop(h); }
}
