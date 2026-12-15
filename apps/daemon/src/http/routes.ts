import { readWorldModel } from "../world/local-model.ts";
import { gameBuilds } from "../game-builds.ts";
import { editDesktop, imageMime, point } from "../personal/desktop.ts";
import { catalogSearch } from "../personal/search.ts";
import { personalRoutes } from "../personal/routes.ts";
import { helperLibrary } from "../runs/artifacts.ts";
// The daemon's API. The page never holds a provider key and never writes SQL: it asks here.
import { decisionKeys } from "../judges/provider.ts";
import { a2uiCatalogue } from "@egg/blocks/defs";
import { Card, type BubbleAttachment, type LocalVoiceTurn, type EggRecord, fieldOf, mimeOf, newId, pageModule, type Proposal, QuerySpec, routinesOf, serialise, SPEND_PERIODS, type SpendPeriod, withEmbedBridge, DOCUMENT_FILE } from "@egg/schema";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { App } from "../app.ts";
import { loadKeys, saveKeys, saveSettings, speaksOf } from "../config.ts";
import { applyOps } from "../data/ops.ts";
import { matchRelations, parseLine } from "../data/quickadd.ts";
import { labeller, query } from "../data/query.ts";
import { allRecords, getRecord, recordsOf } from "../data/records.ts";
import { search } from "../data/search.ts";
import { lookDeeper } from "../data/search-ask.ts";
import { indexFilesSoon } from "../data/search-files.ts";
import { indexSeen } from "../data/search-sites.ts";
import { safePath } from "../definition/files.ts";
import { siteType } from "../definition/sites.ts";
import { promoteCard } from "../definition/promote.ts";
import { applyStructure, previewStructure, redoEntry, timeline, undoEntry } from "../definition/structure.ts";
import { countUse, signal } from "../stage.ts";
import { voicePrice } from "../spend/prices.ts";
import { serveKept } from "../models/serve.ts";
import { voiceCue } from "../voice/cue.ts";
import { heardLine, spokenTurn } from "../voice/turn.ts";
import { voiceTopic } from "../voice/topic.ts";
import { createVoiceSession } from "../voice/session.ts";
import { codexVoicePoll, codexVoiceText, stopCodexVoice, type Said, type ToolAnswer } from "../voice/codex-voice.ts";
import { codexLiveNow } from "../runs/codex-live.ts";
import { isTier } from "../runs/models.ts";
import { giveComputer, letGo, profileOf, removeRoutine, type RoutineInput, saveRoutine } from "../hatchlings/profile.ts";
import { roomNow } from "../hatchlings/room.ts";
import { teachRoutes } from "../hatchlings/teach.ts";
import { charterRoutes } from "../hatchlings/charter-routes.ts";
import { memoryRoutes } from "../memory/routes.ts";
import { phoneRoutes } from "../cloud/phone.ts";
import { heartbeatAppRoutes } from "../hatchlings/heartbeat-apps.ts";
import { sourceRoutes } from "../cloud/sources.ts";
import { walletRoutes } from "../cloud/wallet.ts";
import { loginRoutes } from "../cloud/logins.ts";
import { connectionRoutes } from "../cloud/connections.ts";
import { cloudRoutes } from "../cloud/routes.ts";
import { called } from "../you.ts";
import { Greeting } from "../hatchlings/greeting.ts";
import type { Services } from "../services.ts";
import { answerCloud, answerRoutes } from "./answers.ts";
import { HttpError, type Router } from "./router.ts";
import { sendFile } from "./send.ts";
import { publishRoutes } from "../publish/routes.ts";
import { worldRoutes } from "../world/routes.ts";
import { creatureRoutes } from "../creatures/routes.ts";
import { characterRoutes } from "../hatchlings/character.ts";
import { askPicture, type PictureAsk } from "../data/picture-ask.ts";
import { computerChanged } from "../computer/here.ts";

export function routes(r: Router, app: App): void {
  const s = () => { if (!app.services) throw new HttpError(409, "No workspace is open yet"); return app.services; };
  const egg = () => s().egg;
  personalRoutes(r,s);

  r.get("/api/status", async () => app.status());
  r.get("/api/you", async () => ({ name: await called() }));
  // Opal's one line at home. `sky` is the weather in a word or two, when the page knows it.
  const greetings = new WeakMap<Services, Greeting>();
  r.get("/api/greeting", async (c) => {
    const sv = s();
    let g = greetings.get(sv);
    if (!g) greetings.set(sv, (g = new Greeting(sv)));
    const sky = (c.query.get("sky") ?? "").slice(0, 40) || null;
    return { text: await g.line(sky) };
  });
  r.post("/api/setup", async (c) => app.setup(await c.body()));
  r.post("/api/settings/decision", async (c) => {
    saveKeys(decisionKeys(await c.body(), loadKeys()));
    app.services?.refreshDecisionApi();
    return app.status();
  });
  r.get("/api/settings", async () => ({ settings: s().settings, keys: Object.fromEntries(Object.entries(loadKeys()).map(([k, v]) => [k, k === "cloudUrl" ? v : !!v])) }));
  r.post("/api/settings", async (c) => {
    const b = await c.body<{ keys?: Record<string, string>; settings?: Record<string, unknown> }>();
    // A token copied from a terminal can carry the line break it was wrapped at.
    if (b.keys?.claudeToken) b.keys.claudeToken = b.keys.claudeToken.replace(/\s+/g, "");
    if (b.keys?.claudeToken && !/^sk-ant-oat[\w-]{20,}$/.test(b.keys.claudeToken)) throw new HttpError(400, "That is not a Claude subscription token. It starts with sk-ant-oat");
    if (b.settings?.worldModel !== undefined && b.settings.worldModel !== null) {
      const model = readWorldModel(b.settings.worldModel);
      if (!model) throw new HttpError(400, "Use a local server address and a model ID");
      b.settings.worldModel = model;
    }
    if (b.keys) saveKeys(b.keys);
    // An empty token is the owner taking it away, here and in the cloud.
    if (b.keys?.claudeToken === "") await app.services?.cloud.forget("claude-token").catch(() => undefined);
    if (b.settings) saveSettings(b.settings as never);
    if (b.settings && "computer" in b.settings) computerChanged();
    app.services?.reconfigure();
    return app.status();
  });

  // Setting the cloud up and updating its worker, from the app.
  cloudRoutes(r, {
    setup: app.cloudSetup, build: app.cloudBuild, status: () => app.status(), changed: () => app.services?.reconfigure(),
    signIns: async () => {
      const cloud = app.services?.cloud;
      if (!cloud?.connected) return [];
      // Opal's half for the phone has no terminal to sign in from, so only hatchlings made with a cloud half are listed.
      return Promise.all(cloud.halves().filter((h) => egg().definition.hatchlings[h.id]?.runs === "cloud+local").map(async (h) => ({ id: h.id, name: h.name ?? h.id, signedIn: (await cloud.state(h.id).catch(() => null))?.machine?.signedIn ?? [] })));
    },
  });

  // Everything the app needs to draw itself, in one call. After this it follows the event stream.
  r.get("/api/snapshot", async () => {
    const e = egg();
    return {
      definition: e.definition, commit: e.store.commit, problems: e.store.problems, records: allRecords(e.db), seq: e.stream.head,
      stage: { ...s().stage.snapshot(), talks: s().talks.list() }, proposals: s().proposals.list("waiting"), approvals: s().cloud.approvals, growth: s().growth.all(), running: s().runs.running(), work: s().runs.workNow(), requests: s().runs.requests.inView(),
      cloud: s().cloud.connected, voice: s().settings.ears === "local" || !!s().keys.openai || codexLiveNow(), ears: s().settings.ears, hear: s().settings.models.hear, speaks: speaksOf(s().settings), pins: s().pins.list(), nudges: s().nudges.list(),
    };
  });

  r.get("/api/events", (c) => {
    const e = egg();
    // A stream the browser opens again by itself says the last event it saw: it goes on from there, not from
    // where the page first began, which would show everything since a second time.
    const seen = [c.req.headers["last-event-id"], c.query.get("since")].map(Number).filter((n) => Number.isFinite(n) && n >= 0);
    const since = seen.length ? Math.max(...seen) : e.stream.head;
    c.res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
    // A first line at once, so the page knows the stream is open before anything happens.
    c.res.write(": open\n\n");
    const send = (ev: { seq: number }) => c.res.write(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
    for (const ev of e.stream.since(since)) send(ev);
    const off = e.stream.subscribe(send);
    const beat = setInterval(() => c.res.write(": beat\n\n"), 20_000);
    c.req.on("close", () => { off(); clearInterval(beat); });
  });

  // Data
  r.post("/api/ops", async (c) => applyOps(egg().data, await c.body()));
  r.post("/api/query", async (c) => query(egg().db, egg().definition, (await c.body<{ spec: unknown }>()).spec));
  r.get("/api/records/:id", (c) => getRecord(egg().db, c.params.id!) ?? (() => { throw new HttpError(404, "No such record"); })());
  r.post("/api/quickadd", async (c) => {
    const b = await c.body<{ collection: string; line: string; fields?: string[]; data?: Record<string, unknown> }>();
    const e = egg();
    const col = e.definition.collections[b.collection];
    if (!col) throw new HttpError(404, "No such collection");
    const label = labeller(e.db, e.definition);
    const titles = (id: string) => recordsOf(e.db, id).map((rec) => ({ id: rec.id, title: label(rec.id) }));
    const data = { ...parseLine(b.line ?? "", col, b.fields, recordsOf(e.db, col.id)), ...matchRelations(b.line ?? "", col, titles), ...(b.data ?? {}) };
    if (!Object.keys(data).length) throw new HttpError(400, "Nothing to add");
    const result = applyOps(e.data, { actor: "user", reason: "Quick add", ops: [{ op: "record.create", collection: col.id, data }] });
    return { record: getRecord(e.db, result.created[0]!), batch: result.batch };
  });
  r.get("/api/search", (c) => {
    const q = c.query.get("q") ?? "";
    s().personal.index.refresh();
    const hits = catalogSearch(s().personal.catalog,q,search(egg().db, q, 20, egg().definition));
    if (q.trim().length > 2 && !hits.length) signal(egg(), "search-empty", null, { q });
    return { hits };
  });
  // The owner asked search to look deeper: a small model, nobody's, points at where what they mean may be (data/search-ask.ts).
  r.post("/api/search/deeper", async (c) => lookDeeper(s(), String((await c.body<{ q?: string }>()).q ?? "")));
  // An embed or a website, shown, says what is written on it: its scripts' words included (data/search-sites.ts).
  r.post("/api/search/seen", async (c) => {
    const b = await c.body<{ page?: string; block?: string; file?: string; title?: string; heads?: string[]; text?: string }>();
    indexSeen(egg().db, egg().definition, egg().store.dir, { page: String(b.page ?? ""), block: String(b.block ?? "") }, { file: String(b.file ?? ""), title: String(b.title ?? ""), heads: Array.isArray(b.heads) ? b.heads : [], text: String(b.text ?? "") });
    return { ok: true };
  });
  r.post("/api/use", async (c) => { const key = String((await c.body()).key).slice(0, 80); countUse(egg(), key); if (key.startsWith("page:")) s().pins.visit(key.slice(5)); });
  // The owner's own pins on the rail. A hatchling pins with its tool.
  r.get("/api/pins", () => ({ pins: s().pins.list() }));
  // What the heartbeat raised. Taken, its first hatchling starts on it; otherwise it is put away.
  r.get("/api/nudges", () => ({ nudges: s().nudges.list() }));
  r.post("/api/nudges/:id", async (c) => { const b = await c.body<{ take?: boolean; words?: string }>(); if (!s().nudges.decide(c.params.id!, !!b.take, typeof b.words === "string" ? b.words : undefined)) throw new HttpError(404, "No such nudge"); return { nudges: s().nudges.list() }; });
  r.post("/api/pins", async (c) => { const b = await c.body<{ page?: string; on?: boolean }>(); try { return { pins: s().pins.set(String(b.page ?? ""), !!b.on) }; } catch (e) { throw new HttpError(404, (e as Error).message); } });

  // Definition
  r.get("/api/definition", () => ({ definition: egg().definition, commit: egg().store.commit, problems: egg().store.problems }));
  r.post("/api/definition", async (c) => {
    const b = await c.body<{ changes: { path: string; content: string | null }[]; reason: string }>();
    await egg().store.userEdit(b.changes, b.reason || "Edit");
    return { commit: egg().store.commit };
  });
  r.post("/api/definition/undo", async () => ({ undone: await egg().store.undoLastEdit() }));
  r.post("/api/definition/redo", async () => ({ redone: await egg().store.redoLastEdit() }));
  r.post("/api/definition/flush", async () => ({ commit: await egg().store.flush() }));
  r.post("/api/structure/preview", async (c) => previewStructure(egg(), await c.body()));
  r.post("/api/structure/apply", async (c) => applyStructure(egg(), await c.body()));
  r.get("/api/timeline", () => ({ entries: timeline(egg()).map((t) => ({ id: t.id, at: t.at, kind: t.kind, actor: t.actor, summary: t.summary, reason: t.reason, run: t.run, batch: t.batch, commit: t.commit_id, undone: !!t.undone })) }));
  r.post("/api/timeline/:id/undo", async (c) => { await egg().store.flush(); await undoEntry(egg(), c.params.id!); });
  r.post("/api/timeline/:id/redo", async (c) => { await egg().store.flush(); await redoEntry(egg(), c.params.id!); });
  r.get("/api/catalogue", () => a2uiCatalogue());

  // Stage and hatchlings
  const resolveAttachments = (input?: {id: string}[]): BubbleAttachment[] => {
    const requested = Array.isArray(input) ? input : [];
    if (input !== undefined && !Array.isArray(input)) throw new HttpError(400, "Attachments must be a list");
    const ids = [...new Set(requested.map((a) => a?.id).filter((id): id is string => typeof id === "string"))];
    if (ids.length > 8) throw new HttpError(400, "Attach up to 8 files");
    return ids.map((id) => {
      const row = egg().db.get<{ id: string; name: string; mime: string | null; size: number }>("SELECT id, name, mime, size FROM files WHERE id = ?", id);
      if (!row || !existsSync(join(egg().dir, "files", id))) throw new HttpError(400, "An attachment is missing");
      return { id: row.id, name: row.name, mime: row.mime ?? "application/octet-stream", size: row.size };
    });
  };
  r.post("/api/chat", async (c) => {
    const b = await c.body<{ text?: string; hatchling?: string; context?: string; heard?: string; voice?: LocalVoiceTurn; attachments?: { id: string }[]; goal?: boolean }>();
    const attachments = resolveAttachments(b.attachments);
    const text = typeof b.text === "string" ? b.text.trim() : "";
    if (!text && !attachments.length) throw new HttpError(400, "Say something or attach a file");
    if (b.voice) return spokenTurn(s(), b.voice, text, b.hatchling, b.context, b.heard);
    s().chat(text, b.hatchling, b.context, typeof b.heard === "string" ? b.heard : undefined, attachments, b.goal === true);
  });
  // Something made apart (makes.ts): a game, a world, a figure or a body, in a conversation of its own. `job` again says more.
  r.get("/api/game-builds", (c) => ({ builds: gameBuilds(s(), c.query.get("talk"), c.query.has("only")) }));
  r.post("/api/makes", async (c) => {
    const b = await c.body<{ job?: unknown; text?: unknown; context?: unknown; hatchling?: unknown; title?: unknown; attachments?: unknown }>();
    const text = typeof b.text === "string" ? b.text.trim().slice(0, 2000) : "";
    if (!text) throw new HttpError(400, "Say what to make");
    const ids = Array.isArray(b.attachments) ? [...new Set(b.attachments.map((a) => (a as { id?: unknown })?.id).filter((id): id is string => typeof id === "string"))].slice(0, 8) : [];
    const attachments: BubbleAttachment[] = ids.flatMap((id) => {
      const row = egg().db.get<{ id: string; name: string; mime: string | null; size: number }>("SELECT id, name, mime, size FROM files WHERE id = ?", id);
      return row && existsSync(join(egg().dir, "files", id)) ? [{ id: row.id, name: row.name, mime: row.mime ?? "application/octet-stream", size: row.size }] : [];
    });
    const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
    return { talk: s().makes.ask({ job: str(b.job, 40), text, context: str(b.context, 4000), hatchling: str(b.hatchling, 60), title: str(b.title, 40), attachments }) };
  });
  // The voice's drawer hands work over. It is a turn like any other: if the hatchling is working, the turn ends that, puts it down or runs beside it.
  r.post("/api/thinker", async (c) => {
    const b = await c.body<{ task: string; screen?: string; refs?: string[]; hatchling?: string; goal?: boolean }>();
    const hatchling = b.hatchling && egg().definition.hatchlings[b.hatchling] ? b.hatchling : "h_first";
    const before = new Set(s().runs.running(hatchling).map((r) => r.id));
    const context = [typeof b.screen === "string" && b.screen ? "Current UI labels and data:\n" + b.screen.slice(0, 6500) : "", b.refs?.length ? `The user is referring to: ${b.refs.join(", ")}` : ""].filter(Boolean).join("\n");
    await s().turn(b.task, hatchling, context || undefined, undefined, true, [], b.goal === true);
    await new Promise((res) => setTimeout(res, 50));
    return { operation: s().runs.running(hatchling).find((r) => r.source === "chat" && !before.has(r.id))?.id ?? null };
  });
  r.post("/api/stop", async (c) => ({ stopped: await s().runs.stop(String((await c.body()).hatchling ?? "h_first"), "own", true) }));
  // What the owner asked that is not done yet: in view, picked up again, or dropped by them.
  r.get("/api/requests", () => ({ requests: s().runs.requests.inView() }));
  r.post("/api/requests/:id/drop", (c) => ({ dropped: s().runs.requests.drop(c.params.id!) }));
  r.post("/api/requests/:id/again", (c) => { const id = c.params.id!; if (s().runs.requests.get(id)) s().runs.requests.moves.add(id, "owner", { action: "again" }); return { started: s().carryOn(id) }; });
  // Every request in the column of whoever it waits on, with its moves (plan/56-task-board.md).
  r.get("/api/board", (c) => ({ tasks: s().runs.requests.board(c.query.get("since") ?? new Date(Date.now() - 864e5).toISOString(), c.query.has("all")) }));
  // Kept at as a goal, rewritten or as it is (plan/26-several-at-once.md).
  r.post("/api/requests/:id/answer", async (c) => { const b = await c.body<{ text?: string }>(); return { started: typeof b.text === "string" && s().answer(c.params.id!, b.text.slice(0, 4000)) }; });
  r.post("/api/requests/:id/goal", async (c) => { const b = await c.body<{ text?: string }>(); return { started: s().keepAt(c.params.id!, typeof b.text === "string" ? b.text.slice(0, 4000) : undefined) }; });
  r.post("/api/answer", async (c) => { const b = await c.body<{ askId: string; option: string | string[] }>(); return { ok: s().stage.answer(b.askId, b.option) }; });
  r.post("/api/bubbles", async (c) => { const b = await c.body<{ who: "user" | "hatchling"; text: string; hatchling?: string }>(); return s().stage.bubble(b.who, b.text, { hatchling: b.hatchling }); });
  r.post("/api/cards", async (c) => { const b = await c.body<{ card: unknown; arrangement?: never }>(); return s().stage.card(b.card, b.arrangement); });
  r.delete("/api/cards/:id", (c) => s().stage.removeCard(c.params.id!));
  r.post("/api/cards/clear", () => s().stage.clearCards());
  r.post("/api/ink", async (c) => s().stage.ink((await c.body<{ stroke: unknown }>()).stroke));
  r.post("/api/items", async (c) => s().stage.item((await c.body<{ item: unknown }>()).item));
  r.post("/api/items/remove", async (c) => { const ids = (await c.body<{ ids?: unknown }>()).ids; s().stage.removeItems(Array.isArray(ids) ? ids.map(String).slice(0, 1000) : []); });
  r.post("/api/ink/remove", async (c) => { const ids = (await c.body<{ ids?: unknown }>()).ids; s().stage.removeInk(Array.isArray(ids) ? ids.map(String).slice(0, 2000) : []); });

  // Conversations: each has its own bubbles, canvas and agent memory.
  r.get("/api/stage", () => ({ ...s().stage.snapshot(), talks: s().talks.list() }));
  r.get("/api/talks", () => ({ talks: s().talks.list() }));
  r.post("/api/talks", async (c) => {
    const b = await c.body<{ members?: string[] }>();
    const members = (b.members ?? []).filter((id) => egg().definition.hatchlings[id]);
    if (members.length < 2) throw new HttpError(400, "Pick at least two participants");
    return { id: s().talks.between(members, true) };
  });
  r.get("/api/talks/:id", (c) => { const t = s().talks.get(c.params.id!); if (!t) throw new HttpError(404, "There is no such conversation"); return { talk: t, bubbles: s().stage.history(t.id) }; });
  r.post("/api/talks/:id/say", async (c) => {
    const b = await c.body<{ text?: string; screen?: string; goal?: boolean; attachments?: {id: string}[] }>();
    const attachments = resolveAttachments(b.attachments);
    const text = b.text?.trim() ?? "";
    if (!text && !attachments.length) throw new HttpError(400, "Say something or attach a file");
    s().talks.say(c.params.id!, text, b.screen?.slice(0, 6500), attachments, b.goal === true);
  });
  r.delete("/api/talks/:id", (c) => { s().talks.remove(c.params.id!); return { talks: s().talks.list() }; });
  r.post("/api/threads", () => ({ threads: s().stage.newThread() }));
  r.post("/api/threads/:id/open", (c) => { const threads = s().stage.openThread(c.params.id!); s().resumeInterrupted(); return { threads }; });
  r.delete("/api/threads/:id", (c) => ({ threads: s().stage.removeThread(c.params.id!) }));
  r.post("/api/promote", async (c) => { const b = await c.body<{ card: unknown; target?: string }>(); return promoteCard(egg(), Card.parse(b.card), b.target ?? "home"); });
  r.get("/api/runs", (c) => {
    const hatchling = c.query.get("hatchling");
    return { runs: hatchling === null ? s().runs.list() : s().runs.list(12, hatchling) };
  });
  r.get("/api/runs/:id/details", (c) => {
    const details = s().runs.details(c.params.id!);
    if (!details) throw new HttpError(404, "No such run");
    return details;
  });
  // One piece of work as the owner watches it: its steps and its words so far. And stopping it alone.
  r.get("/api/runs/:id/log", (c) => s().runs.log(c.params.id!));
  r.post("/api/runs/:id/stop", async (c) => ({ stopped: await s().runs.stopRun(c.params.id!) }));
  const hatchling = (id: string) => { const h = egg().definition.hatchlings[id]; if (!h) throw new HttpError(404, "No such assistant"); return h; };
  const owner = <T,>(work: Promise<T>) => work.catch((e: Error) => { throw e instanceof HttpError ? e : new HttpError(400, e.message); });
  // Runs one routine now, or the first one. The run itself goes on after the answer.
  r.post("/api/hatchlings/:id/run", async (c) => { const b = await c.body<{ routine?: string }>().catch(() => ({} as { routine?: string })); const h = hatchling(c.params.id!); const r = b.routine; if (r && !routinesOf(h).some((x) => x.id === r)) throw new HttpError(404, "No such routine"); void s().scheduler.run(h, "action", r).catch((e: Error) => egg().stream.emit({ type: "notice", text: e.message.slice(0, 120) })); return { ok: true }; });
  r.get("/api/room", () => roomNow(s()));
  r.get("/api/hatchlings/:id/evolution", c => s().evolution.history(hatchling(c.params.id!).id));
  r.get("/api/hatchlings/:id/evolution/:trial/runs", c => {
    const offset = Number(c.query.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0) throw new HttpError(400, "Invalid offset");
    return s().evolution.uses(hatchling(c.params.id!).id, Number(c.params.trial), offset);
  });
  r.post("/api/hatchlings/:id/evolution/:trial/revert", c => {
    if (!s().evolution.revert(hatchling(c.params.id!).id, Number(c.params.trial))) throw new HttpError(409, "This instruction is no longer active");
    return { ok: true };
  });
  r.get("/api/hatchlings/:id/profile", (c) => profileOf(s(), hatchling(c.params.id!)));
  r.post("/api/hatchlings/:id/routines", async (c) => owner(saveRoutine(s(), hatchling(c.params.id!), await c.body<RoutineInput>())));
  r.delete("/api/hatchlings/:id/routines/:routine", (c) => owner(removeRoutine(s(), hatchling(c.params.id!), c.params.routine!)));
  teachRoutes(r, s);
  charterRoutes(r, s);
  memoryRoutes(r, s);
  phoneRoutes(r, s);
  sourceRoutes(r, s);
  heartbeatAppRoutes(r, s);
  walletRoutes(r, s);
  loginRoutes(r, s);
  connectionRoutes(r, s);
  publishRoutes(r, s, app);
  worldRoutes(r, s);
  creatureRoutes(r, s);
  characterRoutes(r, s);
  r.delete("/api/hatchlings/:id", (c) => owner(letGo(s(), hatchling(c.params.id!))));
  r.post("/api/hatchlings/:id/computer", (c) => giveComputer(s(), hatchling(c.params.id!)).catch((e: Error) => { throw new HttpError(400, e.message); }));
  r.post("/api/hatchlings/:id/name", async (c) => {
    const name = String((await c.body()).name ?? "").trim().slice(0, 24) || null;
    const h = hatchling(c.params.id!);
    if (name === h.name) return;
    await owner(egg().store.userEdit([{ path: `hatchlings/${h.id}.json`, content: serialise({ ...h, name }) }], name ? `Name ${name}` : `Clear ${h.name}'s name`));
  });
  // A hatchling's own model: a tier, or "auto" to follow the work (or Opal's setting). Its work in flight moves there now.
  r.post("/api/hatchlings/:id/model", async (c) => {
    const h = hatchling(c.params.id!);
    const model = String((await c.body()).model ?? "auto");
    if (model !== "auto" && !isTier(model)) throw new HttpError(400, "No such model");
    const { model: _was, ...rest } = h;
    await egg().store.userEdit([{ path: `hatchlings/${h.id}.json`, content: serialise(model === "auto" ? rest : { ...rest, model }) }], `${s().talks.name(h.id)} thinks with ${model === "auto" ? "the work's model" : model}`);
    s().runs.retarget(h.id);
  });
  r.post("/api/voice/cue", async c => {
    const { text, previous } = await c.body();
    if (typeof text !== "string") return { cue: null };
    return { cue: await voiceCue(s().judge, text, typeof previous === "string" ? previous : "") };
  });
  r.post("/api/voice/topic", async c => {
    const { from, text, previous } = await c.body<{ from: string; text: string; previous?: string }>();
    return { target: await voiceTopic(egg().definition, s().judge, from, text, previous) };
  });
  r.post("/api/voice/heard/:id", c => heardLine(s(), c.params.id!));
  r.post("/api/voice/session", async (c) => { const b = await c.body<{ sdp: string; resume?: { role: "user" | "assistant"; text: string }[]; delegation?: "responses" | "client" }>(); return createVoiceSession(s(), b.sdp, b.resume, b.delegation); });
  // Live voice through Codex: the page runs the tools Codex calls, answers here, and waits for the next.
  r.post("/api/voice/codex/:id", async (c) => { const b = await c.body<{ answers?: ToolAnswer[] }>().catch(() => ({} as { answers?: ToolAnswer[] })); return codexVoicePoll(c.params.id!, Array.isArray(b.answers) ? b.answers : []); });
  r.post("/api/voice/codex/:id/text", async (c) => ({ ok: await codexVoiceText(c.params.id!, await c.body<Said>()).catch(() => false) }));
  r.post("/api/voice/codex/:id/stop", (c) => { stopCodexVoice(c.params.id!); return { ok: true }; });

  // What the egg has used. The voice and its drawer run in the page, so the page tells what they used: seconds
  // of voice, or the drawer's tokens. Both are paid for by the OpenAI key, or by the ChatGPT plan when the voice runs
  // through Codex, and belong to the module on screen.
  r.get("/api/spend", (c) => { const p = c.query.get("period") as SpendPeriod; return s().spend.report(SPEND_PERIODS.includes(p) ? p : "week"); });
  r.post("/api/spend", async (c) => {
    const b = await c.body<{ kind?: string; seconds?: number; standby?: boolean; plan?: boolean; model?: string; input?: number; output?: number; cached?: number; page?: string | null }>();
    const page = b.page ? egg().definition.pages[b.page] : undefined;
    const where = { hatchling: "h_first", module: (page && pageModule(egg().definition, page)) ?? null, billed: "key" as const };
    const n = (v: unknown, max: number) => Math.min(max, Math.max(0, Number(v) || 0));
    if (b.kind === "voice") { const seconds = n(b.seconds, 3600); s().spend.add({ ...where, kind: "voice", model: s().settings.models.voice, seconds, usd: voicePrice(seconds, !!b.standby), ...(b.plan ? { billed: "plan" as const } : {}) }); }
    else if (b.kind === "canvas") { const cached = n(b.cached, 1e7); s().spend.add({ ...where, kind: "canvas", model: String(b.model || s().settings.models.drawer).slice(0, 60), input: Math.max(0, n(b.input, 1e7) - cached), output: n(b.output, 1e7), cacheRead: cached }); }
    else throw new HttpError(400, "Unknown use");
  });

  // Proposals
  r.get("/api/proposals", () => ({ proposals: s().proposals.list() }));
  answerRoutes(r, s);

  // Growth
  r.get("/api/growth", () => ({ growth: s().growth.all() }));
  r.post("/api/growth/review", async () => ({ growth: await s().growth.reviewAll("on demand") }));
  r.post("/api/growth/:subject/:action", async (c) => {
    const b = await c.body<{ path?: string; text?: string }>();
    const g = s().growth;
    const { subject, action } = c.params as { subject: string; action: string };
    if (action === "seen") g.seen(subject);
    else if (action === "comment" && b.text) g.comment(subject, b.text, b.path ?? null);
    else if (action === "grow" && b.path) {
      if (!g.grow(subject, b.path)) throw new HttpError(409, "This idea is no longer waiting to run.");
    }
    else if (action === "decline" && b.path) g.decline(subject, b.path, b.text);
    else throw new HttpError(400, "Unknown action");
    return { growth: g.get(subject) };
  });

  // Files
  r.post("/api/files", async (c) => {
    const owner = s(), target = owner.egg, folder = c.query.get("folder");
    const bytes = await c.raw();
    if (owner !== s() || (folder !== null && c.query.get("workspace") !== target.db.meta("personal:workspace")))
      throw new HttpError(409, "Workspace changed. Open the folder again.");
    const id = newId("file"), path = join(target.dir, "files", id);
    const name = decodeURIComponent(String(c.req.headers["x-file-name"] ?? "file")).slice(0, 200);
    const mime = String(c.req.headers["content-type"] || "application/octet-stream");
    const purpose = c.query.get("appearance");
    if (purpose && (!["background","icon"].includes(purpose) || folder === null || !imageMime.test(mime))) throw new HttpError(400,"Choose an image");
    const position = c.query.has("x") && c.query.has("y") ? point.parse({x:Number(c.query.get("x")), y:Number(c.query.get("y"))}) : null;
    mkdirSync(join(target.dir, "files"), { recursive: true });
    try {
      target.db.transaction(() => {
        if (folder !== null && !purpose) owner.personal.catalog.placeUploadedFile(id, folder);
        writeFileSync(path, bytes, { flag: "wx" });
        target.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, ?, ?, ?, ?)", id, name, mime, bytes.length, new Date().toISOString(), purpose ? "appearance" : "user");
        if (folder !== null) {
          if (purpose === "background") editDesktop(owner.personal.catalog,folder,{op:"background",image:id});
          else if (purpose === "icon") editDesktop(owner.personal.catalog,folder,{op:"icon",ref:c.query.get("ref") ?? "",icon:null,image:id});
          else if (position) editDesktop(owner.personal.catalog,folder,{op:"position",ref:"file:"+id,point:position});
        }
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") rmSync(path, { force: true });
      throw error;
    }
    indexFilesSoon(target.db, target.dir);
    owner.personal.tell();
    return { id, name, mime, size: bytes.length };
  });
  r.get("/api/files", () => ({ files: egg().db.all("SELECT id, name, mime, size, at, source FROM files ORDER BY at DESC LIMIT 200") }));
  // What a file is, so a preview knows how to show it before it loads it.
  r.get("/api/files/:id/about", (c) => {
    const row = egg().db.get<{ id: string; name: string; mime: string | null; size: number }>("SELECT id, name, mime, size FROM files WHERE id = ?", c.params.id!);
    if (!row) throw new HttpError(404, "No such file");
    return { ...row, mime: row.mime || mimeOf(row.name) };
  });
  r.get("/api/files/:id", (c) => {
    const row = egg().db.get<{ name: string; mime: string | null }>("SELECT name, mime FROM files WHERE id = ?", c.params.id!);
    const path = join(egg().dir, "files", c.params.id!.replace(/[^A-Za-z0-9_]/g, ""));
    if (!row || !existsSync(path)) throw new HttpError(404, "No such file");
    // Ranges, so a video or a song can be sought through. ?download keeps the file's own name.
    const size = statSync(path).size;
    const how = c.query.get("download") !== null ? "attachment" : "inline";
    const head = { "content-type": row.mime || mimeOf(row.name), "accept-ranges": "bytes", "content-disposition": `${how}; filename*=UTF-8''${encodeURIComponent(row.name)}`, "x-content-type-options": "nosniff", "content-security-policy": "sandbox" };
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(c.req.headers.range ?? ""));
    if (range && size > 0 && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
      if (start >= size || start > end) { c.res.writeHead(416, { "content-range": `bytes */${size}` }); c.res.end(); return; }
      c.res.writeHead(206, { ...head, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}` });
      sendFile(path, c.res, { start, end });
      return;
    }
    c.res.writeHead(200, { ...head, "content-length": size });
    sendFile(path, c.res);
  });

  // What the voice on this computer runs on: fetched from outside once, kept in Egg's folder, served from there.
  r.get("/api/models/:host/.+", (c) => serveKept(c.params.host!, new URL(c.req.url ?? "/", "http://x").pathname.split("/").slice(4).map(decodeURIComponent).join("/"), c.req, c.res));

  // A website's own files, from sites/<page id>/ in the definition, on its own origin (sites.localhost). Its pages get the bridge.
  r.get("/api/site/:site/.+", (c) => {
    const rest = decodeURIComponent(new URL(c.req.url ?? "/", "http://x").pathname.split("/").slice(4).join("/")) || "index.html";
    let path: string;
    try { path = join(egg().store.dir, "sites", safePath(c.params.site!), safePath(rest)); } catch { throw new HttpError(404, "No such file"); }
    // A site that is a document has no index: its text is the page.
    if (rest === "index.html" && !existsSync(path) && existsSync(join(dirname(path), DOCUMENT_FILE))) path = join(dirname(path), DOCUMENT_FILE);
    if (!existsSync(path) || !statSync(path).isFile()) throw new HttpError(404, "No such file");
    const type = siteType(path);
    if (type.startsWith("text/html")) {
      const page = Buffer.from(withEmbedBridge(readFileSync(path, "utf8")));
      c.res.writeHead(200, { "content-type": type, "content-length": page.length, "cache-control": "no-cache", "x-content-type-options": "nosniff" });
      c.res.end(page);
      return;
    }
    c.res.writeHead(200, { "content-type": type, "content-length": statSync(path).size, "cache-control": "no-cache", "x-content-type-options": "nosniff" });
    sendFile(path, c.res);
  });

  // The cloud halves, reached only through the daemon so the token stays here.
  r.get("/api/cloud/:hatchling/:what", async (c) => {
    const { hatchling, what } = c.params as { hatchling: string; what: string };
    if (what === "file") {
      const bytes = await s().cloud.call<ArrayBuffer>("GET", `/h/${hatchling}/files/${encodeURIComponent(c.query.get("key") ?? "")}`, undefined, {}, true);
      c.res.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": "attachment", "x-content-type-options": "nosniff" });
      c.res.end(Buffer.from(bytes));
      return;
    }
    if (what === "library") return helperLibrary(s(), hatchling);
    if (!["state", "activity", "approvals"].includes(what)) throw new HttpError(404, "Unknown");
    return s().cloud.call("GET", `/h/${hatchling}/${what}${what === "activity" ? `?after=${Number(c.query.get("after") ?? 0)}` : ""}`);
  });
  r.post("/api/cloud/:hatchling/:what", async (c) => {
    const { hatchling, what } = c.params as { hatchling: string; what: string };
    const b = await c.body<Record<string, unknown>>();
    if (what === "pull") { const h = s().cloud.halves().find((x) => x.id === hatchling); return { results: h ? await s().cloud.pull(h) : [] }; }
    if (what === "approve") return answerCloud(s(), hatchling, b.approval, b.decision, b.remark);
    if (["run", "stop", "reset", "terminal"].includes(what)) return s().cloud.call("POST", `/h/${hatchling}/${what}`, b);
    throw new HttpError(404, "Unknown");
  });

  // Helpers the page tools use.
  // The drawer's picture: the best match kept at once, or one made. The card waits on the page meanwhile.
  r.post("/api/picture", async (c) => {
    const b = await c.body<PictureAsk>();
    try { return await askPicture({ egg: egg(), keys: s().keys, fetcher: s().fetcher }, { ...b, keep: true }); }
    catch (e) { throw new HttpError(422, (e as Error).message); }
  });
  r.post("/api/fill", async (c) => {
    const b = await c.body<{ record: string; field: string; value: unknown }>();
    const rec = getRecord(egg().db, b.record) as EggRecord | undefined;
    const col = rec && egg().definition.collections[rec.collection];
    if (!rec || !col || !fieldOf(col, b.field)) throw new HttpError(404, "No such field");
    return applyOps(egg().data, { actor: "user", reason: "Filled by voice", ops: [{ op: "record.update", id: rec.id, set: { [b.field]: b.value } }] });
  });
  void QuerySpec;
}
