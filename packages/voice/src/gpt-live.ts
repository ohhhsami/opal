// The GPT-Live engine: the voice contract over WebRTC. Responses delegation by default, client delegation by callback.
import type { AppStatus } from "@egg/schema";
import type { ConnectOptions, VoiceEngine, VoiceSession, VoiceStatus } from "./contract.ts";
import { codexRelay, type CodexRelay } from "./codex-relay.ts";
import { drawerRunner, pendingReply, type DrawerRunner } from "./gpt-live-drawer.ts";
import { openLink, type Link, type LinkDeps, type ServerEvent } from "./gpt-live-link.ts";
import { watchLevels, type LevelWatch } from "./levels.ts";
import { hasApps, liveApps, SILENT } from "./live-apps.ts";
import { routeRemote } from "./tone.ts";
import { turnLog, type Turn } from "./turns.ts";

export { SILENT };

/** A task the voice handed over under client delegation. It carries no text: read the transcript. */
export type ClientDelegation = { id: string; think(text: string): void; say(text: string): void; instruct(text: string): void };

export type GptLiveOptions = ConnectOptions & {
  /** Subscribe before the WebRTC offer, through reconnects, until close. */
  watchApps?: (update: (apps: AppStatus) => void) => () => void;
  /** Saved turns to seed the first session with, oldest first. */
  resume?: Turn[];
  /** Send `tools` to the drawer with `session.update` once the session starts. Off: the daemon's set stands. */
  syncTools?: boolean;
  /** Start a new session, seeded with recent turns, when the connection drops. Default true. */
  autoReconnect?: boolean;
  /** Client delegation: called for each `session.delegation.created` aimed at the client. */
  onDelegation?: (delegation: ClientDelegation) => void;
  /** `plan`: the session runs through Codex on the ChatGPT sign-in, so its seconds are on the plan, not a key. */
  onUsage?: (usage: { seconds: number; contextRatio?: number; plan?: boolean }) => void;
  /** What the drawer's model used for one response, as its completion reports it. `input` includes `cached`. */
  onBackendUsage?: (usage: { model?: string; input: number; output: number; cached: number }) => void;
};

export type GptLiveDeps = LinkDeps & { AudioContext?: new () => AudioContext; sleep: (ms: number) => Promise<void>; now: () => number };

const MAX_ATTEMPTS = 4;
const STABLE_MS = 10_000;
const CLOSE_WAIT_MS = 2000;
/** Through Codex no usage events come: the page counts the seconds itself, this often. */
const PLAN_METER_MS = 5000;
/** Appends take 500 tokens at most. */
const APPEND_MAX_CHARS = 1500;

export function browserDeps(): GptLiveDeps {
  const g = globalThis as unknown as { RTCPeerConnection?: LinkDeps["RTCPeerConnection"]; AudioContext?: new () => AudioContext };
  if (!g.RTCPeerConnection || !globalThis.navigator?.mediaDevices) throw new Error("voice needs a browser with WebRTC");
  return {
    RTCPeerConnection: g.RTCPeerConnection,
    getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
    fetch: (url, init) => fetch(url, init),
    playRemote(stream) {
      const audio = new Audio();
      audio.autoplay = true;
      audio.srcObject = stream as MediaStream;
      void audio.play().catch(() => {});
      // The hatchling's voice tone, when it has one, is a pass between the stream and the speakers.
      const tone = routeRemote(stream as MediaStream, audio);
      const stop = () => {
        tone.close();
        audio.pause();
        audio.srcObject = null;
      };
      return (fadeMs) => {
        if (!fadeMs || audio.paused) return stop();
        if (audio.muted) return tone.fade(fadeMs).then(stop);
        // An ease out, so the voice falls away rather than being cut.
        const from = audio.volume, start = performance.now();
        return new Promise<void>((resolve) => {
          const step = () => {
            const t = Math.min(1, (performance.now() - start) / fadeMs);
            audio.volume = from * (1 - t) * (1 - t);
            if (t < 1) return void setTimeout(step, 16);
            stop();
            resolve();
          };
          step();
        });
      };
    },
    AudioContext: g.AudioContext,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
}

const num = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
const PENDING = "The helper accepted the task. Until its result arrives, work is pending even while its computer starts. Wait silently. Never infer a connection failure or retry.";

export async function connectGptLive(options: GptLiveOptions, deps: GptLiveDeps = browserDeps()): Promise<VoiceSession> {
  const emit = options.onEvent;
  const turns = turnLog(options.resume);
  let link: Link | null = null;
  let runner: DrawerRunner | null = null;
  let relay: CodexRelay | null = null;
  let planMeter: ReturnType<typeof setInterval> | null = null;
  /** The voice's own channel gave a transcript, so Codex's relayed one is not needed. */
  let channelHeard = false;
  let levels: LevelWatch | null = null;
  let audio: AudioContext | null = null;
  let status: VoiceStatus | null = null;
  let muted = false;
  let closing = false;
  let attempts = 0;
  let liveSince = 0;
  let seq = 0;
  let closedSeen: (() => void) | null = null;
  const counted = new Set<string>();

  const setStatus = (next: VoiceStatus, extra: { sessionId?: string; reason?: string } = {}) => {
    if (next === status) return;
    status = next;
    emit({ type: "status", status: next, ...extra });
  };
  const sendOn = (target: Link | null, type: string, body: Record<string, unknown> = {}): boolean =>
    target?.send({ type, event_id: `egg_${++seq}`, ...body }) ?? false;
  const send = (type: string, body?: Record<string, unknown>) => sendOn(link, type, body);
  const append = (kind: "thinking" | "commentary" | "instructions", text: string, delegationId: string | null = null) => {
    const content = text.trim().slice(0, APPEND_MAX_CHARS);
    if (!content) return;
    if (relay) return relay.say(kind === "commentary" ? "speech" : "developer", content);
    send(`session.${kind}.append`, { delegation_id: delegationId, content });
  };

  // The speaker and drawer have distinct contexts. Update both silently (E9, E10).
  const apps = liveApps();
  function tellSpeaker(note: string) {
    const size = APPEND_MAX_CHARS - SILENT.length - 1;
    for (let i = 0; i < note.length; i += size) append("thinking", SILENT + " " + note.slice(i, i + size));
  }
  function updateApps(status: AppStatus) {
    // Codex receives both updates directly from the daemon's stream.
    if (!link || relay) return;
    const text = SILENT + " " + status.facts;
    tellSpeaker(status.facts);
    send("response.item.create", { item: { type: "message", role: "developer", content: [{ type: "input_text", text }] } });
  }
  const unwatch = options.watchApps?.(status => {
    if (!closing && apps.accept(status)) updateApps(status);
  });
  const runTool = async (name: string, args: unknown) => {
    const from = link;
    const result = await options.onToolCall(name, args);
    if (from !== link || closing || !["app_status", "ask_thinker", "answer_handoff"].includes(name)) return result;
    const latest = apps.latest();
    // A receipt goes to the drawer. Keep the speaker informed even when the
    // connection hasn't changed, without asking it to respond or do more work.
    const receipt = name !== "app_status" && pendingReply(result) ? PENDING : "";
    let facts = "";
    if (hasApps(result)) {
      const current = apps.result(result);
      if (current !== result) return current; // Superseded by a removal or account change.
      if (!relay && (name === "app_status" || result.facts !== latest?.facts)) facts = result.facts;
    } else if (result && typeof result === "object" && "facts" in result && typeof result.facts === "string") {
      if (latest) return { ...result, ...latest };
      facts = result.facts;
    }
    if (receipt || facts) tellSpeaker([receipt, facts].filter(Boolean).join(" "));
    return result;
  };

  function teardown() {
    relay?.stop();
    relay = null;
    if (planMeter) clearInterval(planMeter);
    planMeter = null;
    runner?.stop();
    runner = null;
    levels?.stop();
    levels = null;
    link?.shut();
    link = null;
  }
  const finish = (reason: string) => { unwatch?.(); setStatus("closed", { reason }); };

  function onMessage(event: ServerEvent, from: Link, run: DrawerRunner) {
    if (from !== link) return;
    switch (event.type) {
      case "session.input_transcript.delta":
      case "session.output_transcript.delta": {
        if (typeof event.delta !== "string" || !event.delta) return;
        const who = event.type === "session.input_transcript.delta" ? "user" : "assistant";
        channelHeard = true;
        turns.add(who, event.delta);
        return emit({ type: who, delta: event.delta, startMs: num(event.start_ms), endMs: num(event.end_ms) });
      }
      case "session.paused":
        return setStatus("standby");
      case "session.resumed":
        return setStatus("live");
      case "session.usage.updated": {
        const seconds = num((event.usage as { seconds?: unknown } | undefined)?.seconds);
        if (seconds !== undefined) options.onUsage?.({ seconds, contextRatio: num((event.context_window as { usage_ratio?: unknown } | undefined)?.usage_ratio) });
        return;
      }
      case "session.delegation.created": {
        const d = (event.delegation ?? event) as { id?: unknown; target?: unknown };
        // The voice can acknowledge the turn itself. Cancel the extra automatic prompt before
        // the drawer runs. Responses delegation accepts context at session scope.
        if (d.target === "responses" && !relay) {
          send("session.thinking.append", { delegation_id: null, content: "" });
          return;
        }
        const id = typeof d.id === "string" ? d.id : typeof event.delegation_id === "string" ? event.delegation_id : null;
        if (d.target !== "client" || !id) return;
        if (!options.onDelegation) return emit({ type: "error", message: "client delegation has no handler", code: "no_delegation_handler", fatal: false });
        return options.onDelegation({
          id,
          think: (text) => append("thinking", text, id),
          say: (text) => append("commentary", text, id),
          instruct: (text) => append("instructions", text, id),
        });
      }
      case "response.event": {
        const inner = event.event as ServerEvent | undefined;
        if (inner && typeof inner.type === "string") {
          run.handle(String(event.delegation_id ?? ""), inner);
          const r = inner.response as { id?: unknown; model?: unknown; usage?: { input_tokens?: unknown; output_tokens?: unknown; input_tokens_details?: { cached_tokens?: unknown } } } | undefined;
          // A response ends once, but may say so with more than one event: its usage is counted once.
          if (r?.usage && /^response\.(completed|done|incomplete)$/.test(inner.type) && !(typeof r.id === "string" && counted.has(r.id))) {
            if (typeof r.id === "string") counted.add(r.id);
            options.onBackendUsage?.({ model: typeof r.model === "string" ? r.model : undefined, input: num(r.usage.input_tokens) ?? 0, output: num(r.usage.output_tokens) ?? 0, cached: num(r.usage.input_tokens_details?.cached_tokens) ?? 0 });
          }
        }
        return;
      }
      case "session.closed":
        return closedSeen ? closedSeen() : dropped(from, String(event.reason ?? "closed"));
      case "error": {
        const e = (event.error ?? {}) as { message?: unknown; code?: unknown };
        return emit({ type: "error", message: String(e.message ?? "voice error"), code: typeof e.code === "string" ? e.code : undefined, fatal: false });
      }
    }
  }

  async function open(): Promise<void> {
    const next = await openLink({ sessionUrl: options.sessionUrl, micDeviceId: options.micDeviceId, resume: turns.list() }, deps);
    if (closing) return next.shut();
    const run = drawerRunner({
      send: (type, body) => void sendOn(next, type, body),
      onToolCall: runTool,
      currentResult: apps.result,
      onEvent: emit,
      allowed: options.tools?.map((t) => t.name),
    });
    link = next;
    runner = run;
    liveSince = deps.now();
    if (next.via === "codex" && next.calls) {
      channelHeard = false;
      relay = codexRelay({
        calls: next.calls, fetch: deps.fetch, sleep: deps.sleep, onToolCall: runTool, currentResult: apps.result, onEvent: emit, allowed: options.tools?.map((t) => t.name),
        onHeard: (h) => { if (next !== link || channelHeard) return; turns.add(h.type, h.delta); emit({ type: h.type, delta: h.delta }); },
        onClosed: (reason) => dropped(next, reason),
      });
      const since = liveSince;
      planMeter = setInterval(() => options.onUsage?.({ seconds: (deps.now() - since) / 1000, plan: true }), PLAN_METER_MS);
    }
    if (next.apps) apps.accept(next.apps);
    const latest = apps.latest();
    if (latest && latest.revision > (next.apps?.revision ?? -1)) updateApps(latest);
    for (const track of next.mic.getTracks()) track.enabled = !muted;
    if (muted && !relay) send("session.input_audio.mute");
    if (deps.AudioContext) {
      audio ??= new deps.AudioContext();
      void audio.resume();
      levels = watchLevels({
        context: audio,
        mic: next.mic as MediaStream,
        remote: () => next.remote() as MediaStream | null,
        muted: () => muted,
        now: deps.now,
        onChange: (what, on) => emit({ type: what, on }),
      });
    }
    setStatus("live", { sessionId: next.sessionId });
    if (options.instructions) append("instructions", options.instructions);
    if (options.syncTools && options.tools && !relay) send("session.update", { session: { delegation: { responses: { tools: options.tools } } } });
    next.listen(
      (event) => onMessage(event, next, run),
      (reason) => dropped(next, reason),
    );
  }

  function dropped(from: Link, reason: string) {
    if (from !== link || closing) return;
    teardown();
    if (options.autoReconnect === false || reason === "content" || reason === "close_requested") return finish(reason);
    if (deps.now() - liveSince > STABLE_MS) attempts = 0;
    void reconnect(reason);
  }

  /** A new session, seeded with the saved text of recent turns. */
  async function reconnect(reason: string) {
    setStatus("reconnecting", { reason });
    while (!closing) {
      if (attempts >= MAX_ATTEMPTS) {
        emit({ type: "error", message: "the voice connection was lost", code: reason, fatal: true });
        return finish(reason);
      }
      await deps.sleep(attempts === 0 ? 0 : 500 * 2 ** (attempts - 1));
      attempts++;
      if (closing) return;
      try {
        return await open();
      } catch {
        // Try again, more slowly.
      }
    }
  }

  setStatus("connecting");
  try {
    await open();
  } catch (error) {
    finish("failed");
    throw error;
  }

  return {
    setMuted(next) {
      muted = next;
      for (const track of link?.mic.getTracks() ?? []) track.enabled = !next;
      if (!relay) send(next ? "session.input_audio.mute" : "session.input_audio.unmute");
    },
    // Marked as not for saying, so a change on screen is never taken as a turn to answer.
    pushContext: (text) => { if (text.trim()) append("thinking", `${SILENT} ${text.trim()}`); },
    say: (text) => append("commentary", text),
    instruct: (text) => append("instructions", text),
    sendText(text) {
      const typed = text.trim();
      if (!typed) return;
      turns.add("user", ` ${typed}`);
      if (relay) return relay.say("user", typed);
      send("response.item.create", { item: { type: "message", role: "user", content: [{ type: "input_text", text: typed }] } });
      send("response.create");
    },
    async close(options) {
      if (closing) return;
      closing = true;
      if (link && options?.fadeMs) await link.fade(options.fadeMs);
      if (link && !relay) {
        const closed = new Promise<void>((resolve) => {
          closedSeen = resolve;
        });
        if (send("session.close")) await Promise.race([closed, deps.sleep(CLOSE_WAIT_MS)]);
      }
      teardown();
      void audio?.close();
      finish("close_requested");
    },
    micLevel: () => levels?.micLevel() ?? 0,
    outLevel: () => levels?.outLevel() ?? 0,
    bands: (which, into) => { if (levels) levels.bands(which, into); else into.fill(0); },
  };
}

/** GPT-Live behind the engine contract. */
export const gptLive: VoiceEngine = { connect: (options) => connectGptLive(options) };
