import { canvasCreationsChanged, invalidate as refreshPersonal } from "./personal/store.ts";
// Live data. The daemon's numbered event stream feeds a TanStack DB collection, so views are live queries
// with optimistic updates and no hand-written refetching. After a reconnect the stream resumes where it left off.
import { assistantName, modelAccessPrompt, isDialogue, type Approval, type SetupRequest, type ChannelCall, type OutMessage, type EggRecord, type GrowthRecord, newId, type Op, type Pin, type Proposal, type Suggestion, type Run, type RunEvent, type StreamEvent, type Bubble, type Card, type InkStroke, type BoardItem, type TalkInfo, type DailyHandoff, type ThreadInfo, type OwnerRequest, type WorkItem, type CreatureDraft } from "@egg/schema";
import { createCollection } from "@tanstack/db";
import { flushSync } from "react-dom";
import { ApiError, get, post } from "./api.ts";
import { openSetup } from "./views/open-setup.ts";
import { throughPrivateLink } from "./LinkBar.tsx";
import { buildOf } from "./build.ts";
import { getState, go, type PendingCard, setState, toast } from "./state.ts";
import { mentioned } from "@egg/voice";
import { drafted } from "./mini/drafts.ts";
import { roomId } from "./views/room.ts";
import { refresh as refreshPublished, share } from "./views/published/store.ts";
import { worldPostsChanged } from "./views/published/world-posts.ts";
import { adopt, follow } from "./stage/canvas-store.ts";
import { recentBubbles } from "./stage/chat-transcript.ts";
import { renamed, shown, wantsToShow } from "./stage/showing.ts";
import { hasFloor, raise } from "./stage/floor.ts";
import { localVoiceEvent } from "./stage/local-reply.ts";
import { noteRun, workChanged } from "./stage/work.ts";
import { actOf, isCardTool } from "./wisp/act.ts";

type Writer = { begin: (o?: { snapshot?: boolean }) => void; write: (m: { type: "insert" | "update"; value: EggRecord } | { type: "delete"; key: string }) => void; commit: () => unknown; markReady: () => void };
let writer: Writer | null = null;
let queued: (() => void)[] = [];
/** Batches the page is waiting to see come back on the stream, so optimistic state is dropped at the right moment. */
const landed = new Set<number>();
const waiters = new Map<number, () => void>();

const settle = (wait: unknown) => (wait instanceof Promise ? wait : Promise.resolve());

export const records = createCollection<EggRecord, string>({
  id: "records",
  getKey: (r) => r.id,
  sync: {
    sync: (params) => {
      writer = params as unknown as Writer;
      for (const job of queued) job();
      queued = [];
      return () => { writer = null; };
    },
  },
  // The batch is posted once by `ops`; each mutation only waits for it to come back on the stream.
  onInsert: ({ transaction }) => settle(transaction.metadata?.wait),
  onUpdate: ({ transaction }) => settle(transaction.metadata?.wait),
  onDelete: ({ transaction }) => settle(transaction.metadata?.wait),
});

const withWriter = (job: () => void) => { if (writer) job(); else queued.push(job); };

function applySnapshot(rows: EggRecord[]): void {
  withWriter(() => { writer!.begin({ snapshot: true }); for (const r of rows) writer!.write({ type: "insert", value: r }); writer!.commit(); writer!.markReady(); });
}

function applyData(upserts: EggRecord[], removed: string[]): void {
  withWriter(() => {
    writer!.begin();
    for (const r of upserts) writer!.write({ type: records.has(r.id) ? "update" : "insert", value: r });
    for (const id of removed) if (records.has(id)) writer!.write({ type: "delete", key: id });
    writer!.commit();
  });
}

/** Changes data: optimistic at once, one batch to the daemon, settled when the stream returns it. */
export async function ops(list: Op[], reason?: string): Promise<void> {
  if (!list.length) return;
  const now = new Date().toISOString();
  const withIds = list.map((op) => (op.op === "record.create" && !op.id ? { ...op, id: newId("r") } : op));
  let release!: () => void, reject!: (e: Error) => void;
  const wait = new Promise<void>((res, rej) => { release = res; reject = rej; });
  wait.catch(() => undefined);
  const metadata = { wait };
  for (const op of withIds) {
    try {
      if (op.op === "record.create") records.insert({ id: op.id!, collection: op.collection, data: op.data, body: op.body, createdAt: now, updatedAt: now, createdBy: "user", deletedAt: null }, { metadata });
      else if (op.op === "record.update") records.update(op.id, { metadata }, (d) => { d.data = { ...d.data, ...op.set }; if (op.body !== undefined) d.body = op.body; d.updatedAt = now; });
      else if (op.op === "link.set") records.update(op.from, { metadata }, (d) => { d.data = { ...d.data, [op.field]: op.to }; });
      else if (op.op === "record.delete") records.delete(op.id, { metadata });
    } catch { /* the daemon is the authority; a record missing here is still sent */ }
  }
  try {
    const result = await post<{ batch: number }>("/api/ops", { actor: "user", reason, ops: withIds });
    if (landed.has(result.batch)) { landed.delete(result.batch); release(); }
    else { waiters.set(result.batch, release); setTimeout(() => { waiters.delete(result.batch); release(); }, 4000); }
  } catch (e) {
    reject(e as Error);
    toast(e instanceof ApiError ? e.message.replace(/^op \d+: /, "") : "That did not save");
    throw e;
  }
}

async function refreshDefinition(): Promise<void> {
  const d = await get<{ definition: never; commit: string | null }>("/api/definition");
  const apply = () => setState({ definition: d.definition, commit: d.commit });
  // Changes inside a panel use the browser's View Transitions. The store is outside React's transitions, so React
  // commits inside the update: the browser captures the new definition drawn, not the old one or a blank.
  if (document.startViewTransition && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const transition = document.startViewTransition(() => flushSync(apply));
    void transition.ready.catch(() => undefined); // A newer definition may supersede its animation.
  } else apply();
}

let growthRequest = 0;
export async function refreshGrowth(): Promise<void> {
  const request = ++growthRequest;
  const { growth } = await get<{ growth: GrowthRecord[] }>("/api/growth");
  if (request !== growthRequest) return;
  const before = getState().growth;
  const next = Object.fromEntries(growth.map((g) => [g.subject, g]));
  // Something reviewed for the first time was an egg until now.
  const grew = growth.find((g) => (before[g.subject]?.stage ?? "egg") !== g.stage);
  const object = !grew ? "" : grew.subject === "h_first" ? "egg" : `${grew.subjectKind}:${grew.subject}`;
  setState({ growth: next, ...(grew ? { moment: { kind: "growth" as const, object, key: `${grew.subject}:${grew.stage}` } } : {}) });
}

const OVER = ["done", "failed", "stopped", "over-budget"];
/** What several runs come to: the busiest of them. A run put down counts only when nothing else is in flight. */
const busiest = (list: string[]): Run["status"] | undefined => (["running", "checking", "waiting", "queued", "paused"] as const).find((s) => list.includes(s));

function onEvent(ev: StreamEvent): void {
  if (["data","definition","personal","published","inbox"].includes(ev.type)) refreshPersonal();
  localVoiceEvent(ev);
  switch (ev.type) {
    case "data":
      applyData(ev.upserts, ev.removed);
      if (waiters.has(ev.batch)) { waiters.get(ev.batch)!(); waiters.delete(ev.batch); } else { landed.add(ev.batch); if (landed.size > 200) landed.clear(); }
      break;
    case "definition": void refreshDefinition(); break;
    case "growth": void refreshGrowth(); break;
    // Something waiting for a yes or no shows as a toast that stays (views/Waiting.tsx), wherever the owner is.
    case "proposal": setState((s) => ({ proposals: [...s.proposals.filter((p) => p.id !== ev.proposal.id), ...(ev.proposal.status === "waiting" ? [ev.proposal] : [])] })); break;
    case "setup.open": {
      const s = getState();
      const target = s.setups.find(p => p.id === ev.id)?.target;
      if (!throughPrivateLink && target && (s.nav.talk ?? (s.nav.to ? "w." + s.nav.to : s.thread)) === ev.thread) openSetup(target);
      break;
    }
    case "apps":
      if (!throughPrivateLink) {
        dispatchEvent(new CustomEvent("egg:apps", { detail: ev.status }));
        dispatchEvent(new CustomEvent("egg:apps-changed", { detail: ev.status.revision }));
      }
      break;
    case "setups": if (!throughPrivateLink) setState({ setups: ev.setups }); break;
    case "approvals": setState((s) => ({ approvals: { ...s.approvals, [ev.hatchling]: ev.approvals } })); break;
    case "messages": setState({ messages: ev.messages }); break;
    case "calls": setState({ calls: ev.calls }); break;
    case "cloud-auth-needed": {
      const access = ev.access ?? "subscription";
      if (throughPrivateLink) break;
      openSetup({ kind: "helper-model", hatchling: ev.hatchling, agent: ev.agent, access });
      toast(ev.message ?? modelAccessPrompt(assistantName(getState().definition.hatchlings[ev.hatchling]), { agent: ev.agent, access }));
      break;
    }
    case "computers": setState({ computers: ev.hatchlings }); break;
    case "board": setState((s) => ({ boardLines: s.boardLines + 1 })); break;
    case "voice.heard": {
      const { talk } = ev;
      const current = talk ? getState().talkBubbles[talk] : getState().bubbles;
      if (!current?.some(b => b.id === ev.bubble)) break;
      const bubbles = current.map(b => b.id === ev.bubble ? { ...b, spokenReply: ev.line } : b);
      if (talk) setState((s) => ({ talkBubbles: { ...s.talkBubbles, [talk]: bubbles } }));
      else setState({ bubbles });
      break;
    }
    case "bubble": {
      // A helper's words about work handed to it come twice: in the thread, and in its own conversation. Its own is
      // the one that follows or waits; the thread's is only shown.
      // Something made apart (talks `m.…`) speaks only to whoever has its conversation open, and leaves the hatchling's own words alone.
      const apart = !!ev.bubble.talk?.startsWith("m.");
      const copy = (!ev.bubble.talk && !!ev.bubble.hatchling && ev.bubble.hatchling !== "h_first") || (apart && getState().nav.talk !== ev.bubble.talk);
      if (isDialogue(ev.bubble) && !copy && ev.bubble.who === "hatchling" && ev.bubble.hatchling && hasFloor(ev.bubble.hatchling)) said(ev.bubble.hatchling, ev.bubble.text, true);
      // What a hatchling without the floor says to the owner waits with it.
      else if (isDialogue(ev.bubble) && !copy && ev.bubble.who === "hatchling" && !ev.bubble.mark && ev.bubble.text && (ev.bubble.talk ? ev.bubble.talk === `w.${ev.bubble.hatchling}` : true)) raise(ev.bubble.hatchling ?? "h_first", { said: ev.bubble.text });
      const clearLive = isDialogue(ev.bubble) && !apart
        ? ev.bubble.hatchling ?? (ev.bubble.who === "user" ? (ev.bubble.talk?.replace(/^w\./, "") ?? "h_first") : undefined)
        : undefined;
      setState((s) => ({ ...(ev.bubble.talk ? { talkBubbles: s.talkBubbles[ev.bubble.talk] ? { ...s.talkBubbles, [ev.bubble.talk]: recentBubbles([...s.talkBubbles[ev.bubble.talk]!.filter(b => b.id !== ev.bubble.id), ev.bubble]) } : s.talkBubbles } : { bubbles: recentBubbles([...s.bubbles.filter(b => b.id !== ev.bubble.id), ev.bubble]) }), live: clearLive ? { ...s.live, [clearLive]: "" } : s.live })); break;
    }
    case "card": {
      if (ev.card.kind === "choice" && ev.deliveryThread && ev.deliveryThread !== getState().thread) {
        setState(s => ({ otherQuestions: [...s.otherQuestions.filter(c => c.id !== ev.card.id), ev.card] }));
        break;
      }
      // The card takes the place its placeholder was holding, so nothing jumps when it arrives.
      const held = ev.card.by && !getState().cards.some((c) => c.id === ev.card.id) ? getState().pending.find((p) => p.hatchling === ev.card.by) : undefined;
      if (held) adopt(held.id, ev.card.id);
      // A helper can also hand back a card on Opal’s behalf in the conversation that requested it.
      const fresh = !getState().cards.some((c) => c.id === ev.card.id);
      const handedBack = !!ev.deliveryThread && ev.deliveryThread === getState().thread && hasFloor("h_first");
      const mine = handedBack || !ev.card.by || hasFloor(ev.card.by);
      if (fresh && !mine) raise(ev.card.by!, { card: ev.card.id });
      // The canvas never opens by itself: a new card waits behind the canvas button until it is looked at. One whose
      // placeholder was already reached on an open canvas is not asked for again.
      if (held) renamed(held.id, ev.card.id);
      else if (fresh) wantsToShow(ev.card.id, ev.card.by ?? "h_first");
      setState((s) => ({
        // A changed card keeps its place in order; a new one goes last.
        cards: s.cards.some((c) => c.id === ev.card.id) ? s.cards.map((c) => (c.id === ev.card.id ? ev.card : c)) : [...s.cards, ev.card], arrangement: ev.arrangement ?? s.arrangement,
        pending: held ? s.pending.filter((p) => p.id !== held.id) : s.pending, adopted: held ? { ...s.adopted, [ev.card.id]: held.id } : s.adopted,
      }));
      break;
    }
    case "talks": void get<{ talks: TalkInfo[] }>("/api/talks").then((r) => setState({ talks: r.talks })).catch(() => undefined); break;
    case "thread": void get<{ requests: OwnerRequest[]; otherDecisions?: OwnerRequest[] }>("/api/requests").then(r => setState({ requests: r.requests, otherDecisions: r.otherDecisions ?? [] })).catch(() => undefined); window.dispatchEvent(new Event("egg:thread")); void loadStage().finally(() => window.dispatchEvent(new Event("egg:thread-loaded"))); break;
    case "card.remove": shown(ev.id); setState((s) => ({
      cards: s.cards.filter(c => c.id !== ev.id),
      otherQuestions: s.otherQuestions.filter(c => c.id !== ev.id),
      requests: s.requests.map(r => r.questions?.some(q => q.card === ev.id) ? { ...r, questions: r.questions.filter(q => q.card !== ev.id) } : r).filter(r => r.status !== "done" || r.questions?.length),
    })); break;
    case "ink": setState((s) => ({ ink: [...s.ink.filter((k) => k.id !== ev.stroke.id), ev.stroke] })); break;
    case "item": setState((s) => ({ items: s.items.some((k) => k.id === ev.item.id) ? s.items.map((k) => (k.id === ev.item.id ? ev.item : k)) : [...s.items, ev.item] })); break;
    case "item.remove": { const gone = new Set(ev.ids); setState((s) => ({ items: s.items.filter((k) => !gone.has(k.id)) })); break; }
    case "ink.remove": { const gone = new Set(ev.ids); setState((s) => ({ ink: s.ink.filter((k) => !gone.has(k.id)) })); break; }
    case "activity": setState((s) => ({ activity: { ...s.activity, [ev.hatchling]: ev.line } })); break;
    case "work": workChanged(ev.hatchling, ev.work); break;
    case "requests": setState({ requests: ev.requests, otherDecisions: ev.otherDecisions ?? [] }); break;
    case "run": {
      noteRun(ev.run, ev.event);
      const here = getState();
      const dialogue = isDialogue(ev) && (!ev.thread || ev.thread === here.thread || ev.thread === here.nav.talk || ev.thread === `w.${ev.hatchling}`);
      const act = actOf(ev.event, getState().definition.hatchlings[ev.hatchling]?.kind);
      const was = getState().acts[ev.hatchling];
      // Deltas arrive many times a second. Only a change of act is worth a render.
      if (act && (was?.shape !== act.shape || JSON.stringify(was.target) !== JSON.stringify(act.target))) setState((s) => ({ acts: { ...s.acts, [ev.hatchling]: { ...act, at: Date.now() } } }));
      // It has started on something: whoever is in front of you goes back down to the line (orb/presence.ts).
      if ((ev.event.type === "tool_use" || ev.event.type === "tool_start") && Date.now() - (getState().doing[ev.hatchling] ?? 0) > 400) setState((s) => ({ doing: { ...s.doing, [ev.hatchling]: Date.now() } }));
      // GPT-Live owns its draft. Keep the thinker’s stream in the work panel until its answer lands.
      if (ev.event.type === "text_delta" && dialogue && !ev.beside && !ev.hosted) { const t = ev.event.text; setState((s) => ({ liveVoice: { ...s.liveVoice, [ev.hatchling]: ev.voiceTurn }, live: { ...s.live, [ev.hatchling]: (s.live[ev.hatchling] ?? "") + t } })); if (hasFloor(ev.hatchling)) said(ev.hatchling, getState().live[ev.hatchling] ?? ""); }
      drawing(ev.hatchling, ev.event);
      // What it writes is kept as a draft, so the work can be watched before it is part of the app.
      const drafts = drafted(getState().drafts, ev.hatchling, ev.event, getState().definition);
      if (drafts) setState({ drafts });
      if (ev.event.type === "status") {
        const status = ev.event.status;
        const over = OVER.includes(status);
        // A hatchling may have several runs in flight. It is as busy as the busiest, and done when the last is.
        const runs = { ...(getState().runsOf[ev.hatchling] ?? {}) };
        if (over) delete runs[ev.run]; else runs[ev.run] = status;
        const left = busiest(Object.values(runs));
        const idle = over && !left;
        // Its own run's words end with that run, or when it is put down, whatever goes on beside it.
        const quiet = dialogue && !ev.beside && (over || status === "paused");
        setState((s) => ({ runsOf: { ...s.runsOf, [ev.hatchling]: runs }, running: { ...s.running, [ev.hatchling]: left ?? status }, ...(quiet ? { live: { ...s.live, [ev.hatchling]: "" } } : {}), ...(idle ? { doing: { ...s.doing, [ev.hatchling]: 0 }, activity: { ...s.activity, [ev.hatchling]: null }, pending: s.pending.filter((p) => p.hatchling !== ev.hatchling) } : {}) }));
        // Its drafts outlast it by a moment: what it made is still being taken into the app.
        if (over) setTimeout(() => setState((s) => (["queued", "running", "checking", "waiting"].includes(s.running[ev.hatchling] ?? "") ? {} : { drafts: s.drafts.filter((d) => d.by !== ev.hatchling) })), 3000);
      }
      break;
    }
    // The first ride also follows the roster in useBus, so it can take the screen from any view. Later rides are live only.
    // Several in a row ride the one bus, while it has not pulled away.
    case "arrival": if (atHome()) setState((s) => ({ arrivals: [...s.arrivals.slice(-11), { kind: "arrival" as const, object: roomId(ev.hatchling), key: `${ev.hatchling}:${Date.now()}` }] })); break;
    case "open": go({ room: false, page: ev.target }); break;
    case "notice": toast(ev.text); break;
    case "published":
      if (ev.gameTalk) { void refreshPublished(); toast(`${ev.title} is ready`); }
      else share({ source: ev.source, title: ev.title });
      break;
    case "pins": setState({ pins: ev.pins }); break;
    case "world-posts": worldPostsChanged(); break;
    case "nudges": setState({ nudges: ev.nudges }); break;
    case "creature.draft": setState((st) => ({ creatureDrafts: [...st.creatureDrafts.filter((d) => d.id !== ev.draft.id), ev.draft] })); break;
    case "creature.draft.drop": setState((st) => ({ creatureDrafts: st.creatureDrafts.filter((d) => d.id !== ev.id) })); break;
  }
  if (["card", "card.remove", "ink", "ink.remove", "item", "item.remove"].includes(ev.type)) canvasCreationsChanged();
}

/** The room is what is in view: no page, canvas, record or sheet over it, and the window showing. */
function atHome(): boolean {
  if (document.visibilityState !== "visible") return false;
  if (document.querySelector(".app[data-first-arrival]")) return true;
  const n = getState().nav;
  return (n.room || !n.page) && n.stage !== "open" && !n.record && !n.overlay;
}

/** A placeholder appears the moment an agent begins to write a card, and fills in as its first facts arrive. */
function drawing(hatchling: string, event: RunEvent): void {
  if (event.type === "tool_start" && isCardTool(event.name)) {
    const { id, hint } = event;
    // The card may already be there: its placeholder is not brought back.
    if (Object.values(getState().adopted).includes(id)) return;
    const begun = !getState().pending.some((p) => p.id === id);
    setState((s) => {
      const before = s.pending.find((p) => p.id === id);
      const next: PendingCard = { ...(before ?? { id, hatchling, at: Date.now() }), ...hint };
      return { pending: [...s.pending.filter((p) => p.id !== id && Date.now() - p.at < 90_000), next] };
    });
    // It waits behind the canvas button from the moment it is begun, until it is looked at.
    if (begun) wantsToShow(id, hatchling);
  }
  // The call is over. If no card came of it, the placeholder goes.
  if (event.type === "tool_result" && getState().pending.some((p) => p.id === event.id)) setState((s) => ({ pending: s.pending.filter((p) => p.id !== event.id) }));
}

/** The view goes to the card being talked about: the last one named in what a hatchling is saying. */
const heard: Record<string, { length: number; card: string | null }> = {};
function said(hatchling: string, text: string, whole = false): void {
  const before = heard[hatchling] ?? { length: 0, card: null };
  // Speech arrives a few letters at a time. It is looked at again once a few more words are in.
  if (!whole && text.length >= before.length && text.length - before.length < 14) return;
  const cards = getState().cards;
  const nav = getState().nav;
  const visible = nav.stage === "open" && !nav.record && !nav.overlay;
  // Off canvas, wait for a finished reply naming an actual card. A passing topic is too broad to navigate on.
  if (!visible && !whole) return;
  const id = mentioned(whole ? text : text.slice(-260), cards.map((c) => ({ id: c.id, title: c.content.title, topic: visible ? c.topic : undefined })));
  heard[hatchling] = { length: whole ? 0 : text.length, card: whole ? null : id ?? before.card };
  if (id && !visible) wantsToShow(id, hatchling);
  else if (id && id !== before.card) follow(id);
}

type StageNow = { handoff?: DailyHandoff; thread: string; threads: ThreadInfo[]; talks?: TalkInfo[]; bubbles: Bubble[]; cards: Card[]; otherQuestions?: Card[]; ink?: InkStroke[]; items?: BoardItem[] };

/** Loads the conversation the daemon says is current: after a switch, a new one, or a removal. */
export async function loadStage(): Promise<void> {
  const now = await get<StageNow>("/api/stage");
  setState({ thread: now.thread, handoff: now.handoff, threads: now.threads, talks: now.talks ?? [], bubbles: now.bubbles, cards: now.cards, otherQuestions: now.otherQuestions ?? [], ink: now.ink ?? [], items: now.items ?? [], arrangement: null, live: {}, liveVoice: {}, pending: [], adopted: {}, showing: getState().showing.filter((x) => now.cards.some((c) => c.id === x.id)) });
}

/** A page left open across a release would go on running the old code. It loads itself again when the build is new. */
async function freshen(): Promise<void> {
  const mine = buildOf(document.querySelector<HTMLScriptElement>('script[src*="assets/index-"]')?.src);
  const { build } = await get<{ build: string | null }>("/api/build").catch(() => ({ build: null }));
  if (mine && build && mine !== build) location.reload();
}

type Snapshot = { definition: never; commit: string | null; records: EggRecord[]; seq: number; stage: StageNow; proposals: Proposal[]; setups?: SetupRequest[]; approvals?: Record<string, Approval[]>; growth: GrowthRecord[]; running: { id: string; hatchling: string; status: Run["status"] }[]; work?: Record<string, WorkItem[]>; requests?: OwnerRequest[]; otherDecisions?: OwnerRequest[]; cloud: boolean; voice: boolean; ears?: "live" | "local"; hear?: string; speaks?: { model: string; voice: string } | null; pins?: Pin[]; nudges?: Suggestion[] };
let source: EventSource | null = null;
let opens = 0;

/** Loads everything once, then follows the stream. */
export async function connect(): Promise<void> {
  const snap = await get<Snapshot>("/api/snapshot");
  refreshPersonal();
  applySnapshot(snap.records);
  setState({
    ready: true, definition: snap.definition, commit: snap.commit, thread: snap.stage.thread, handoff: snap.stage.handoff, threads: snap.stage.threads, talks: snap.stage.talks ?? [], bubbles: snap.stage.bubbles, cards: snap.stage.cards, otherQuestions: snap.stage.otherQuestions ?? [], ink: snap.stage.ink ?? [], items: snap.stage.items ?? [], proposals: snap.proposals, setups: throughPrivateLink ? [] : snap.setups ?? [], pins: snap.pins ?? [], nudges: snap.nudges ?? [], approvals: snap.approvals ?? {}, voice: snap.voice, ears: snap.ears ?? "live", hear: snap.hear ?? "", speaks: snap.speaks ?? null, cloud: snap.cloud,
    growth: Object.fromEntries(snap.growth.map((g) => [g.subject, g])), running: Object.fromEntries([...new Set(snap.running.map((r) => r.hatchling))].map((h) => [h, busiest(snap.running.filter((r) => r.hatchling === h).map((r) => r.status)) ?? "running"])),
    runsOf: Object.fromEntries([...new Set(snap.running.map((r) => r.hatchling))].map((h) => [h, Object.fromEntries(snap.running.filter((r) => r.hatchling === h).map((r) => [r.id, r.status]))])),
    work: snap.work ?? {}, requests: snap.requests ?? [], otherDecisions: snap.otherDecisions ?? [],
  });
  // Messages to other people that wait for a yes live in the cloud, beside the channels.
  if (snap.cloud) void get<{ waiting: OutMessage[] }>("/api/people").then((p) => setState({ messages: p.waiting })).catch(() => undefined);
  void get<{ calls: ChannelCall[] }>("/api/calls").then((r) => setState({ calls: r.calls })).catch(() => undefined);
  void get<{ drafts: CreatureDraft[] }>("/api/creatures/drafts").then((r) => setState({ creatureDrafts: r.drafts })).catch(() => undefined);
  source?.close();
  const mine = source = new EventSource(`/api/events?since=${snap.seq}`);
  let opened = false;
  // The stream opening a second time, on this connection or a new one, means the daemon went away and came
  // back, as it does after a release. What it knows now may not be what this page last saw (a run it cut off,
  // a hatchling gone), so the page takes everything again and does not replay what it already showed.
  mine.onopen = () => { if (opens++) void freshen(); if (opened) again(); opened = true; };
  mine.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch { /* one bad event never stops the stream */ } };
  // A stream the browser gave up on (the daemon answered with something else) is opened again, not left dead.
  mine.onerror = () => { if (mine.readyState === EventSource.CLOSED && source === mine) again(); };
}

let retry: ReturnType<typeof setTimeout> | null = null;
/** Loads everything again, and keeps trying until the daemon answers. */
function again(): void {
  if (retry) return;
  const go = () => { retry = null; connect().catch(() => { retry ??= setTimeout(go, 1500); }); };
  retry = setTimeout(go, 0);
}
