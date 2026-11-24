// Live data. The daemon's numbered event stream feeds a TanStack DB collection, so views are live queries
// with optimistic updates and no hand-written refetching. After a reconnect the stream resumes where it left off.
import { type EggRecord, type GrowthRecord, newId, type Op, type Proposal, type StreamEvent, type Bubble, type Card, type ThreadInfo } from "@egg/schema";
import { createCollection } from "@tanstack/db";
import { ApiError, get, post } from "./api.ts";
import { getState, go, setState, toast } from "./state.ts";
import { actOf } from "./wisp/act.ts";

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
  // Changes inside a panel use the browser's View Transitions.
  if (document.startViewTransition && !document.hidden) document.startViewTransition(apply); else apply();
}

async function refreshGrowth(): Promise<void> {
  const { growth } = await get<{ growth: GrowthRecord[] }>("/api/growth");
  const before = getState().growth;
  const next = Object.fromEntries(growth.map((g) => [g.subject, g]));
  // Something reviewed for the first time was an egg until now.
  const grew = growth.find((g) => (before[g.subject]?.stage ?? "egg") !== g.stage);
  const object = !grew ? "" : grew.subject === "h_first" ? "egg" : `${grew.subjectKind}:${grew.subject}`;
  setState({ growth: next, ...(grew ? { moment: { kind: "growth" as const, object, key: `${grew.subject}:${grew.stage}` } } : {}) });
}

function onEvent(ev: StreamEvent): void {
  switch (ev.type) {
    case "data":
      applyData(ev.upserts, ev.removed);
      if (waiters.has(ev.batch)) { waiters.get(ev.batch)!(); waiters.delete(ev.batch); } else { landed.add(ev.batch); if (landed.size > 200) landed.clear(); }
      break;
    case "definition": void refreshDefinition(); break;
    case "growth": void refreshGrowth(); break;
    // Something waiting for a yes or no is a reason to open the conversation.
    case "proposal": setState((s) => ({ proposals: [...s.proposals.filter((p) => p.id !== ev.proposal.id), ...(ev.proposal.status === "waiting" ? [ev.proposal] : [])], ...(ev.proposal.status === "waiting" ? { nav: { ...s.nav, chat: true } } : {}) })); break;
    case "bubble": setState((s) => ({ bubbles: [...s.bubbles.filter((b) => b.id !== ev.bubble.id), ev.bubble].slice(-80), live: ev.bubble.hatchling ? { ...s.live, [ev.bubble.hatchling]: "" } : s.live })); break;
    case "card": setState((s) => ({ cards: [...s.cards.filter((c) => c.id !== ev.card.id), ev.card], arrangement: ev.arrangement ?? s.arrangement, nav: s.nav.stage === "closed" ? { ...s.nav, stage: "open" } : s.nav })); break;
    case "thread": void loadStage(); window.dispatchEvent(new Event("egg:thread")); break;
    case "card.remove": setState((s) => ({ cards: s.cards.filter((c) => c.id !== ev.id) })); break;
    case "activity": setState((s) => ({ activity: { ...s.activity, [ev.hatchling]: ev.line } })); break;
    case "run": {
      const act = actOf(ev.event, getState().definition.hatchlings[ev.hatchling]?.kind);
      const was = getState().acts[ev.hatchling];
      // Deltas arrive many times a second. Only a change of act is worth a render.
      if (act && (was?.shape !== act.shape || JSON.stringify(was.target) !== JSON.stringify(act.target))) setState((s) => ({ acts: { ...s.acts, [ev.hatchling]: { ...act, at: Date.now() } } }));
      if (ev.event.type === "text_delta") { const t = ev.event.text; setState((s) => ({ live: { ...s.live, [ev.hatchling]: (s.live[ev.hatchling] ?? "") + t } })); }
      if (ev.event.type === "status") {
        const status = ev.event.status;
        const over = ["done", "failed", "stopped", "over-budget"].includes(status);
        setState((s) => ({ running: { ...s.running, [ev.hatchling]: status }, ...(over ? { live: { ...s.live, [ev.hatchling]: "" }, activity: { ...s.activity, [ev.hatchling]: null } } : {}) }));
      }
      break;
    }
    case "arrival": setState({ moment: { kind: "arrival", object: ev.hatchling, key: `${ev.hatchling}:${ev.seq}` } }); break;
    case "open": go({ room: false, page: ev.target }); break;
    case "notice": toast(ev.text); break;
  }
}

type StageNow = { thread: string; threads: ThreadInfo[]; bubbles: Bubble[]; cards: Card[] };

/** Loads the conversation the daemon says is current: after a switch, a new one, or a removal. */
export async function loadStage(): Promise<void> {
  const now = await get<StageNow>("/api/stage");
  setState({ thread: now.thread, threads: now.threads, bubbles: now.bubbles, cards: now.cards, arrangement: null, live: {} });
}

type Snapshot = { definition: never; commit: string | null; records: EggRecord[]; seq: number; stage: StageNow; proposals: Proposal[]; growth: GrowthRecord[]; running: { hatchling: string; status: never }[]; cloud: boolean; voice: boolean };
let source: EventSource | null = null;

/** Loads everything once, then follows the stream. */
export async function connect(): Promise<void> {
  const snap = await get<Snapshot>("/api/snapshot");
  applySnapshot(snap.records);
  setState({
    ready: true, definition: snap.definition, commit: snap.commit, thread: snap.stage.thread, threads: snap.stage.threads, bubbles: snap.stage.bubbles, cards: snap.stage.cards, proposals: snap.proposals, voice: snap.voice, cloud: snap.cloud,
    growth: Object.fromEntries(snap.growth.map((g) => [g.subject, g])), running: Object.fromEntries(snap.running.map((r) => [r.hatchling, r.status])),
  });
  source?.close();
  source = new EventSource(`/api/events?since=${snap.seq}`);
  source.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch { /* one bad event never stops the stream */ } };
}
