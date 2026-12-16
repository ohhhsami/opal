import { appsChanged, stopApps } from "./cloud/app-access.ts";
import { pendingMail } from "./runs/app-handoff.ts";
import { viewReply } from "./personal/view-reply.ts";
import { PersonalWorkspace } from "./personal/service.ts";
// Everything that runs around one open egg, wired together.
import { NightMemory } from "./memory/night.ts";
import type { Bubble, BubbleAttachment, ChannelName, Hatchling, Proposal } from "@egg/schema";
import { Errands } from "./cloud/errands.ts";
import { refreshSetups } from "./runs/setup-offer.ts";
import { setupReply } from "./runs/setup-reply.ts";
import { reconcileHelperSetups } from "./runs/setup-queue.ts";
import { InStep } from "./cloud/in-step.ts";
import { WorkingComputers } from "./cloud/working.ts";
import { LocalHalf } from "./cloud/local-half.ts";
import { Reach } from "./cloud/reach.ts";
import { Network } from "./publish/network.ts";
import { WorldPosts } from "./world/posts.ts";
import { Creatures } from "./creatures/keep.ts";
import { Makes } from "./makes.ts";
import { Phone } from "./cloud/phone.ts";
import { Sources } from "./cloud/sources.ts";
import { type Keys, loadKeys, loadSettings, type Settings } from "./config.ts";
import type { Egg } from "./egg.ts";
import { Growth } from "./growth/review.ts";
import { ensureMerges } from "./hatchlings/grow.ts";
import { Keepers } from "./hatchlings/keepers.ts";
import { Proposals } from "./hatchlings/proposals.ts";
import { Withdraw } from "./hatchlings/withdraw.ts";
import { WorkSteps } from "./runs/work-steps.ts";
import { resumeInterrupted } from "./runs/recovery.ts";
import { Heartbeat } from "./hatchlings/heartbeat.ts";
import { Polish } from "./polish/polish.ts";
import { BoardLines } from "./hatchlings/board-lines.ts";
import { Nudges } from "./hatchlings/nudges.ts";
import { Pins } from "./pins.ts";
import { Evolution } from "./evolution/evolution.ts";
import { Scheduler } from "./hatchlings/scheduler.ts";
import { Bus } from "./hatchlings/bus.ts";
import { LivePreparation } from "./voice/session.ts";
import { LunaRouter } from "./runs/luna-router.ts";
import { configuredJudge } from "./judges/provider.ts";
import { type Judge } from "./judges/index.ts";
import { AcpDriver } from "./runs/acp.ts";
import { ClaudeDriver } from "./runs/claude.ts";
import { codexDriver } from "./runs/codex.ts";
import type { AgentDriver } from "./runs/driver.ts";
import { FakeDriver } from "./runs/fake.ts";
import { byWords, type Decision, whileBusy } from "./runs/busy.ts";
import { readTurn } from "./runs/effort.ts";
import { goalInWords, goalNote } from "./runs/goals.ts";
import { sameTurn, type DialogueTurn } from "./runs/run-registry.ts";
import { LookBack } from "./runs/look-back.ts";
import { Runs, type StartInput } from "./runs/runner.ts";
import { speak } from "./speak.ts";
import { Limits } from "./runs/limits.ts";
import { MacLogins } from "./logins/mac-logins.ts";
import { Spend } from "./spend/ledger.ts";
import { Stage } from "./stage.ts";
import { Talks } from "./talks.ts";

export class Services {
  readonly personal: PersonalWorkspace;
  readonly night: NightMemory;
  readonly egg: Egg;
  settings: Settings;
  keys: Keys;
  /** How the daemon reaches the web for itself: a test passes its own. */
  readonly fetcher: typeof fetch;
  driver: AgentDriver;
  private readonly driverProvided: boolean;
  judge: Judge;
  /** Model limits met, kept until they reset (runs/limits.ts). */
  limits: Limits;
  readonly stage: Stage;
  readonly proposals: Proposals;
  readonly bus: Bus;
  readonly keepers: Keepers;
  readonly runs: Runs;
  readonly steps = new WorkSteps(this);
  /** A minute after the owner's work ends, the hatchling looks back for anything missed. */
  readonly lookBack: LookBack;
  readonly evolution: Evolution;
  readonly scheduler: Scheduler;
  readonly growth: Growth;
  readonly talks: Talks;
  readonly cloud: LocalHalf;
  /** Where chat apps and apps live: the owner's own cloud, else the shared worker. */
  readonly reach: Reach;
  /** Tasks a local half handed its cloud half, waiting for their answers. */
  readonly errands: Errands;
  /** Keeps cloud halves in step with the egg and with the owner's decisions. */
  readonly inStep: InStep;
  /** Which cloud computers are at work now: the room gives each a TV. */
  readonly working: WorkingComputers;
  readonly phone: Phone;
  /** Sites the owner signed in to in Opal's own Chrome, for helpers (plan/47-logins.md). */
  readonly logins: MacLogins;
  /** Events in apps that start routines: the source lives in the worker (plan/41-app-events.md). */
  readonly sources: Sources;
  /** The network this copy publishes to, and the owner's account on it. */
  readonly network: Network;
  /** Creatures made in this egg, and those waiting on the turntable (plan/37-creatures.md). */
  readonly creatures: Creatures;
  readonly makes: Makes;
  /** False under test, where the cloud is a stand-in and no socket should be opened to it. */
  private readonly live: boolean;
  readonly spend: Spend;
  readonly pins: Pins;
  /** The one helper that writes in the public world, a day at a time (plan/49-world-posts.md). */
  readonly worldPosts: WorldPosts;
  readonly withdraw: Withdraw;
  /** Every 15 minutes, a cheap glance over the whole egg that says nothing or raises one offer. */
  readonly heartbeat: Heartbeat;
  /** What the heartbeat raised, waiting for the owner. */
  readonly nudges: Nudges;
  /** Every few hours, an unseen look at pictures of the pages that changed, and their layout made nicer. */
  readonly polish: Polish;
  /** The whiteboard's lines, each a short sentence of its own. */
  readonly board: BoardLines;
  onDecision?: (p: Proposal, accepted: boolean, comment?: string) => void;

  constructor(egg: Egg, options: { driver?: AgentDriver; settings?: Settings; keys?: Keys; fetcher?: typeof fetch } = {}) {
    this.egg = egg;
    this.personal = new PersonalWorkspace(this);
    this.settings = options.settings ?? loadSettings();
    this.keys = options.keys ?? loadKeys();
    this.fetcher = options.fetcher ?? fetch;
    this.driverProvided = !!options.driver;
    this.driver = options.driver ?? Services.driverFor(this.settings);
    this.judge = this.makeJudge();
    this.limits = new Limits(this.egg.db);
    this.spend = new Spend(egg.db);
    this.stage = new Stage(egg);
    // A taken offer is a turn the user gave with one click: the hatchling that offered does the work.
    // Offered while its work was still in flight, it is more for that work: it takes it in and goes on, never stopped by it.
    this.stage.onOffer = (hatchling, task, run) => void (async () => {
      if (!this.egg.definition.hatchlings[hatchling]) return;
      const took = "The user took your offer with one click: build it now, no plan card and no further question unless it changes or removes existing data.";
      if (run && this.runs.steer(run, task, took)) return;
      await this.runs.start({ hatchling, request: task, origin: "chat", source: "approval", busy: "beside", extra: took });
    })().catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
    // A question answered after a restart: nobody waits on it, so its hatchling gets the answer as a turn.
    this.stage.onLate = ({ by, question, answer, run, thread }) => void (async () => {
      const h = this.egg.definition.hatchlings[by];
      if (!h) return;
      const cloudQuestion = /^cloud-question:(\d+)$/.exec(run ?? "");
      if (cloudQuestion) {
        this.stage.bubble("user", answer, { source: "approval", thread });
        await this.cloud.answerQuestion(h, Number(cloudQuestion[1]), question, answer);
        return;
      }
      // What it was doing when it asked is picked up again, with the answer.
      const asked = run ? this.runs.requests.ofRun(run) : undefined;
      if (asked && this.runs.requests.answered(asked, answer) && this.carryOn(asked, answer, question)) return;
      this.stage.bubble("user", answer, { source: "approval", thread });
      const told = `The user answered "${question}" with: ${answer}`;
      if (h.runs === "cloud+local") { await this.cloud.runNow(h, told); return; }
      await this.runs.start({ hatchling: by, request: answer, thread, origin: "chat", source: "approval", busy: "beside", extra: `You asked the user: "${question}". This is their answer, given after you had stopped waiting for it. Go on from there.` });
    })().catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
    this.proposals = new Proposals(this);
    this.bus = new Bus(this);
    this.keepers = new Keepers(this);
    this.runs = new Runs(this);
    this.lookBack = new LookBack(this);
    this.evolution = new Evolution(this);
    this.night = new NightMemory(this);
    this.scheduler = new Scheduler(this);
    this.growth = new Growth(this);
    this.talks = new Talks(this);
    this.pins = new Pins(this);
    this.worldPosts = new WorldPosts(this);
    this.withdraw = new Withdraw(this);
    this.heartbeat = new Heartbeat(this);
    this.nudges = new Nudges(this);
    this.polish = new Polish(this);
    this.board = new BoardLines(this);
    // A hatchling hatches the first time it does anything: says something, draws a card, starts a run.
    egg.stream.subscribe((ev) => {
      // A save can come from a closing Chrome window or another Mac. Resume
      // paused work even when neither Settings nor the conversation is open.
      if (ev.type === "apps" && ev.status.sitesChecked && ev.status.catalogChecked)
        void refreshSetups(this, true).catch(() => undefined);
      if (ev.type === "bubble" && ev.bubble.who === "user") this.evolution.interrupt();
      const id = ev.type === "bubble" ? (ev.bubble.who === "hatchling" ? ev.bubble.hatchling ?? "h_first" : null) : ev.type === "card" ? ev.card.by ?? "h_first" : ev.type === "run" && ev.event.type === "status" && ev.event.status === "running" ? ev.hatchling : null;
      if (id) this.hatch(id);
      // A module that gets its first collection gets a keeper.
      if (ev.type === "definition") queueMicrotask(() => { for (const step of [() => this.keepers.ensure(), () => ensureMerges(this), () => this.inStep.changed("all")]) { try { step(); } catch { /* one that fails does not stop the others, or the daemon */ } } void this.inStep.reconcile().catch(() => undefined); });
      if (ev.type === "data") { this.scheduler.noteData(ev.actor, ev.upserts); this.inStep.changed(ev.removed.length ? "all" : [...new Set(ev.upserts.map((r) => r.collection))]); }
    });
    this.cloud = new LocalHalf(this, options.fetcher);
    this.reach = new Reach(this, options.fetcher);
    this.network = new Network(this, options.fetcher);
    this.creatures = new Creatures(this);
    this.makes = new Makes(this);
    this.errands = new Errands(this);
    this.inStep = new InStep(this);
    this.working = new WorkingComputers(this);
    queueMicrotask(() => void this.inStep.reconcile().catch(() => undefined));
    this.errands.watch();
    this.phone = new Phone(this);
    this.logins = new MacLogins(this);
    this.sources = new Sources(this);
    this.live = !options.fetcher;
  }

  readonly livePreparation = new LivePreparation();
  private readonly lunaRouter = new LunaRouter((u) => this.spend.add({ kind: "check", billed: "plan", ...u }));
  /** Luna Instant routes subscription work; other judges keep their existing provider. */
  readonly route: Judge = async (state, questions) => {
    if (!this.driverProvided && !this.settings.byKey && this.settings.agent !== "fake") {
      const answer = await this.lunaRouter.judge(state, questions);
      if (answer) return answer;
    }
    return this.judge(state, questions);
  };

  /** The judge is always paid for by a key, and looks after no module in particular. */
  private makeJudge(): Judge {
    return configuredJudge(this.keys, this.settings.models.judge, (u) => this.spend.add({ kind: "check", billed: "key", ...u }), this.fetcher);
  }

  /** Brains beside the one in Settings, made when a limit first sends work to them. */
  private brains = new Map<string, AgentDriver>();
  /** The brain for an agent: the one in Settings, or another vendor's (runs/model-pick.ts). */
  brain(agent: string): AgentDriver {
    if (agent === this.driver.name) return this.driver;
    let d = this.brains.get(agent);
    if (!d) { d = Services.driverFor({ ...this.settings, agent: agent as Settings["agent"] }); this.brains.set(agent, d); }
    return d;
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
    void this.growth.review({ id, name: h.name ?? (h.kind === "first" ? "Opal" : "Helper"), kind: "hatchling" }, "first activity").catch(() => undefined).finally(() => this.hatching.delete(id));
  }

  refreshDecisionApi(): void {
    this.keys = loadKeys();
    this.lunaRouter.close();
    this.judge = this.makeJudge();
  }

  accountChanged(): void {
    if (this.cloud.own) return;
    this.heartbeat.apps.clear();
    appsChanged(this);
    this.cloud.clearApprovals();
    reconcileHelperSetups(this, true);
    void this.logins.finish(false).catch(() => undefined);
    this.phone.moved();
  }

  reconfigure(): void {
    const previous=this.keys;
    const previousReach = this.reach.mark;
    this.settings = loadSettings();
    this.refreshDecisionApi();
    if (previous.networkAccount?.id !== this.keys.networkAccount?.id) this.accountChanged();
    if (previousReach !== this.reach.mark) { this.heartbeat.apps.clear(); appsChanged(this); }
    if (previous.cloudUrl!==this.keys.cloudUrl || previous.cloudToken!==this.keys.cloudToken) {
      reconcileHelperSetups(this, true);
      // Chat apps and apps live somewhere else now (cloud/reach.ts). What the shared worker kept for this copy goes.
      this.phone.people.reset();
      this.phone.moved();
      void this.reach.leave().catch(() => undefined);
    }
    if (!this.driverProvided) { void this.driver.close?.()?.catch(() => undefined); this.driver = Services.driverFor(this.settings); }
    for (const d of this.brains.values()) void d.close?.()?.catch(() => undefined);
    this.brains.clear();
    // Keys and the choice of agent live in the app. Whenever they change, the cloud is told.
    void this.cloud.sync().catch((e: Error) => this.egg.stream.emit({ type: "notice", text: `Cloud: ${e.message.slice(0, 120)}` }));
  }

  /** Bubbles for the short part, cards for the rest. */
  speak(text: string, hatchling: string, run?: string, talk?: string, topic?: string, here?: boolean, channel?: ChannelName, thread?: string): void { speak(this.stage, text, hatchling, run, talk, topic, here, channel, thread); }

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
  async turn(text: string, hatchling = "h_first", context?: string, heard?: string, quiet = false, attachments: BubbleAttachment[] = [], goal = false, voiceTurn?: string, retryTurn?: DialogueTurn, receipt?: Bubble["receipt"]): Promise<void> {
    // The owner is at this Mac: chat messages come here, not to another Mac on the same cloud.
    if (!retryTurn) this.phone.here();
    this.evolution.interrupt();
    // `/goal` typed, or a goal said in so many words, makes the turn a goal (plan/26-several-at-once.md).
    if (!goal) ({ goal, text } = goalInWords(text));
    const talk = hatchling === "h_first" ? undefined : this.talks.helper(hatchling);
    // The same words again a moment later are one turn heard twice, not a second request.
    if (!quiet && !attachments.length && this.stage.echo(text, talk, voiceTurn)) return;
    // The owner speaks: a look back waits for the next pause, and one in flight gives way.
    const thread = retryTurn?.thread ?? talk ?? this.stage.thread;
    const followUp = !goal && !attachments.length && !retryTurn && pendingMail(this, thread, hatchling, text);
    if (followUp) {
      const pending = await followUp;
      if (pending) {
        if (!quiet) this.stage.bubble("user", text, { talk, thread, voiceTurn, receipt });
        this.stage.bubble("hatchling", pending, { hatchling, talk, thread, voiceTurn, ...(quiet ? { requestedReply: true } : {}) });
        return;
      }
    }
    if (!quiet && !goal && !attachments.length && !retryTurn && setupReply(this, thread, text)) {
      this.stage.bubble("user", text, { talk, thread, voiceTurn, receipt });
      return;
    }
    const railDecision = !goal && !attachments.length && !retryTurn && viewReply(this, thread, text, voiceTurn);
    if (railDecision) {
      const railAnswer = await railDecision;
      if (!quiet) this.stage.bubble("user", text, { talk, thread, voiceTurn, receipt });
      // Asked by GPT-Live (quiet): marked as a requested reply, so the voice says it.
      this.stage.bubble("hatchling", railAnswer, { hatchling, talk, thread, voiceTurn, ...(quiet ? { requestedReply: true } : {}) });
      return;
    }
    const previousTurn = this.runs.currentTurn(thread);
    const replyTo = retryTurn ?? this.runs.beginTurn(thread, text, quiet);
    const looking = this.lookBack.yieldTo(hatchling);
    if (looking) await looking;
    const read = heard?.replace(/<canvas[\s\S]*$/i, "").replace(/```[\s\S]*$/, "").replace(/\s+/g, " ").trim() ?? "";
    const request = text.trim() || "Please inspect the attached files and tell me what you find.";
    // What it makes apart (makes.ts) is never weighed against new words here: those go in its own conversation.
    const work = this.runs.dialogueWork(hatchling, replyTo.thread);
    const own = this.runs.front(hatchling);
    const front = work.find(r => r.id === own?.id);
    // What was shown of a reply the user spoke over goes into the thread before their words. Otherwise their words show at once.
    const say = () => { if (!quiet) this.stage.bubble("user", text, { talk, thread: replyTo.thread, voiceTurn, receipt, attachments: attachments.length ? attachments : undefined }); };
    if (!(front && read)) say();
    // Whether the words are work, and how hard to think, are weighed while the words are placed, so they cost no extra wait.
    const last = read || this.lastReply(replyTo.thread);
    const { effort, asks: judged } = readTurn(this.route, request, last);
    // A goal is work whatever its words.
    const asks = goal ? undefined : judged;
    let d: Decision = { how: "stop" };
    const past = this.runs.topics.recent(replyTo.thread, hatchling, this.runs.busyTopics(hatchling));
    if (work.length || past.length) {
      d = await whileBusy(this.judge, work.map(r => ({
        ...r, earlier: !sameTurn(this.runs.replyTo(r.id), previousTurn), asking: r.status === "waiting" ? this.stage.askOf(r.id) : undefined,
      })), request, heard !== undefined, last, past);
      // Files reach a run only when it starts.
      if (d.how === "steer" && attachments.length) d = { how: "beside" };
      // A goal is a request of its own, kept at: it takes the place of the work it would steer, carrying what that was asked.
      if (d.how === "steer" && goal) d = { how: "stop" };
      // While its own work is put down there is nothing in flight to end or put down: something new runs beside it.
      if ((d.how === "stop" || d.how === "pause") && this.runs.putDown(hatchling)) d = { how: "beside" };
    }
    if (this.runs.stale(replyTo)) d = { how: "beside" };
    if (d.how === "steer") {
      const onFront = d.run === front?.id;
      const note = !onFront || heard === undefined ? "" : read
        ? `They spoke over your reply. It had got this far: "${read}". Do not repeat what they read.`
        : "They spoke over you before any of your reply was shown.";
      if (front && read) { if (onFront) this.speak(`${read.slice(0, 1200)} …`, hatchling, voiceTurn ? front?.id : undefined, talk); say(); }
      if (this.runs.steer(d.run, request, [context, note].filter(Boolean).join("\n\n"), voiceTurn, replyTo)) return;
      // It was landing its work: the words wait for it, then are weighed again.
      await this.runs.ended(d.run);
      return this.turn(text, hatchling, context, undefined, true, attachments, goal, voiceTurn, replyTo);
    }
    if (d.how === "back") {
      if (front && read) say();
      // More for earlier work goes on with what that work was asked, not a request of its own.
      const again = this.runs.requests.ofTopic(replyTo.thread, d.topic);
      void this.runs.start({ hatchling, request, voiceTurn, replyTo, origin: "chat", talk, extra: [context, goal ? goalNote([]) : ""].filter(Boolean).join("\n\n") || undefined, busy: "beside", topic: d.topic, again, attachments, effort: goal ? "high" : effort, goal, asks }).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
      return;
    }
    const how = d.how;
    const ends = how === "stop" && !!front;
    const cut = heard === undefined || (front && !ends) ? "" : read
      ? `The user spoke over your last reply and it was stopped. It had got this far: "${read}". Nothing after that was written. Go on from what they say now, and do not repeat what they read.`
      : "The user spoke over you before any of your reply was shown, and it was stopped. Go on from what they say now.";
    // The work these words end is not done. Unless they cancel it, it is still asked for, so nothing said is lost.
    const unfinished = !ends ? "" : byWords(request) === "stop"
      ? `These words stopped your work on "${front.request}" before it was finished.`
      : `Your work on "${front.request}" was not finished when these words came, and has stopped. It is still to do unless they cancel it or ask for something in its place: do it together with what they ask now, and say if part of it is left.`;
    const extra = [context, cut, unfinished].filter(Boolean).join("\n\n");
    // The reply in flight ends first, so none of it arrives after the user's words. What was shown of it stays in the thread.
    // Words that cancel drop what the work was asked; any others carry it to the run that follows.
    const cancels = ends && byWords(request) === "stop";
    if (ends && !cancels) this.runs.requests.carry(front.id);
    if (ends) await this.runs.stop(hatchling, "front", cancels);
    if (front && read) { if (ends) this.speak(`${read.slice(0, 1200)} …`, hatchling, voiceTurn ? front?.id : undefined, talk); say(); }
    void this.runs.start({ hatchling, request, voiceTurn, replyTo, origin: "chat", talk, extra: [extra, goal ? goalNote([]) : ""].filter(Boolean).join("\n\n") || undefined, busy: how, attachments, effort: goal ? "high" : effort, goal, asks }).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  /** The last thing a hatchling said in this conversation: what new words may answer. */
  private lastReply(thread: string): string {
    return this.stage.dialogue(thread, 1, "hatchling")[0]?.text ?? "";
  }

  /**
   * The owner asks for a request that is not done to be picked up again, beside whatever else is going on. `answer`:
   * their answer to what its hatchling last asked (`asked`, when that was a question card), said in the conversation
   * and given to the run.
   */
  carryOn(id: string, answer?: string, asked?: string, reviewing = false): boolean {
    const r = this.runs.requests.get(id);
    if (!r || r.status === "working" || r.status === "done" || r.status === "dropped") return false;
    if (!this.egg.definition.hatchlings[r.hatchling]) return false;
    // It goes on where it was asked: in a talk, there; in a thread, there too, a helper's words included, as when it
    // was handed the work. A helper asked in its own conversation has its talk as the place it was asked.
    const where = this.runs.requests.threadOf(id) ?? this.stage.thread;
    const talk = this.talks.get(where) ? where : undefined;
    const here = !talk && r.hatchling !== "h_first";
    if (answer) this.stage.bubble("user", answer, { talk, thread: where, source: "task" });
    // A goal is told every try before this one, the owner's answers among them, so it finds another way.
    const history = r.goal ? this.runs.requests.triesOf(r.id) : [];
    const revised = !!history.at(-1)?.was;
    const offerAnswers = r.run && this.egg.db.meta(`offer-answers:${r.run}`);
    const extra = [
      offerAnswers && `Decisions already made about separate offers (accepted offers have their own work): ${offerAnswers}. Respect each answer.`,
      r.goal && goalNote(history),
      r.note && `Previous request status: ${r.note}`,
      !answer && r.said && `The helper's last report: "${r.said}"`,
      reviewing && "Check the original artifact and each requested item. Complete what was already requested where possible. If a decision really belongs to the owner, call ask_user with one concrete question naming the item and the choice. Give answers that state what happens to that item. Ask independent questions separately. An optional follow-up is a separate offer. A caveat by itself needs no decision. If blocked, report exactly which item is missing and why.",
      answer ? `You last said: "${asked ?? r.said ?? ""}". The user answers: "${answer}". Go on with this answer.`
        : reviewing ? "" : "The user asks you to carry on with this. Inspect the actual saved work first. Finish only what is missing from the request. If it is already complete, report where it is and stop.",
      !revised && r.nextStep && `Previously identified unfinished step: ${r.nextStep}`,
      !revised && r.queue && `Previous plan: ${r.queue}`,
    ].filter(Boolean).join("\n\n");
    void this.runs.start({ hatchling: r.hatchling, request: r.text, queue: revised ? undefined : r.queue, origin: "chat", source: "task", talk, thread: where, here, busy: "beside", topic: r.topic ?? undefined, again: r.id, effort: "high", extra })
      .catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
    return true;
  }

  /** The owner answers what a request's hatchling asked, and it goes on with the answer. */
  answer(id: string, text: string): boolean { const t = text.trim(); return !!t && this.runs.requests.answered(id, t) && this.carryOn(id, t); }

  /** The owner keeps at a request not done, as a goal: rewritten (`text`) or as it is. */
  keepAt(id: string, text?: string): boolean { return this.runs.requests.keepAt(id, text) && this.carryOn(id); }

  chat(text: string, hatchling = "h_first", context?: string, heard?: string, attachments: BubbleAttachment[] = [], goal = false): void {
    void this.turn(text, hatchling, context, heard, false, attachments, goal).catch((e: Error) => this.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }

  resumeInterrupted(): void {
    this.runs.requests.resumeChecks(this.judge);
    this.runs.requests.resumeGoalRetries();
    this.steps.drain();
    resumeInterrupted(this);
    void this.phone.flush().catch(() => undefined);
    this.runs.requests.reviewPartial();
  }

  start(): void {
    // Each on its own: one that trips over something left behind does not keep the egg from opening.
    for (const step of [() => this.personal.start(), () => this.resumeInterrupted(), () => this.scheduler.start(), () => this.keepers.ensure(), () => ensureMerges(this), () => void this.cloud.sync().catch(() => undefined), () => { if (this.live) { this.phone.listen(); this.logins.start(); void this.reach.leave().catch(() => undefined); } }, () => this.withdraw.listen()]) {
      try { step(); } catch (e) { console.error("Opal: a step of opening the workspace failed", e); }
    }
  }
  async stop(): Promise<void> { stopApps(this); this.livePreparation.stop(); this.lunaRouter.close(); this.runs.requests.stopGoalRetries(); await this.personal.stop(); this.lookBack.stop(); this.errands.stop(); this.inStep.stop(); this.working.stop(); this.scheduler.stop(); this.withdraw.stop(); this.phone.close(); await this.logins.stop(); await this.night.stop(); await this.evolution.stop(); await this.runs.shutdown(); await this.driver.close?.(); for (const d of this.brains.values()) await d.close?.().catch(() => undefined); }
}
