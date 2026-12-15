// Live voice through Codex, on the ChatGPT sign-in, for an owner with no OpenAI key (plan/07-stage-voice-canvas.md).
// Used only when `codexLive()` said the sign-in opens it. The page's WebRTC offer goes to Codex
// (`thread/realtime/start`, webrtc), and Codex's answer comes back. Codex's thread stands in for the drawer: it
// gets the drawing rules and the page tools, and each tool call it makes waits here until the page runs it and
// answers through `codexVoicePoll`. Codex's own transcript rides along, in case the voice's events say none.
import { randomUUID } from "node:crypto";
import { HttpError } from "../http/router.ts";
import type { CodexRpc } from "../runs/codex-rpc.ts";
import { codexApps, type VoiceApps } from "./codex-apps.ts";
import { openDrawer, type Drawer, type VoiceStandby } from "./codex-thread.ts";
export { dynamicTool, type PageTool } from "./codex-thread.ts";
export type ToolCall = { id: string; name: string; args: unknown };
export type ToolAnswer = { id: string; result?: unknown; error?: string };
export type Heard = { type: "user" | "assistant"; delta: string };
export type Polled = { calls: ToolCall[]; heard: Heard[]; closed?: true };

type Reply = { contentItems: { type: "inputText"; text: string }[]; success: boolean };
type Live = { rpc: CodexRpc; threadId: string; apps: ReturnType<typeof codexApps>; calls: ToolCall[]; heard: Heard[]; open: Map<string, (r: Reply) => void>; wake: (() => void) | null; seen: number; idle: ReturnType<typeof setInterval>; closed: boolean };

const lives = new Map<string, Live>();
const START_MS = 20_000;
const CALL_MS = 30_000;
const POLL_MS = 20_000;
/** A session no page has asked after for this long is stopped. */
const IDLE_MS = 60_000;

const reply = (text: string, success: boolean): Reply => ({ contentItems: [{ type: "inputText", text }], success });
const asText = (result: unknown): string => (result === undefined ? '{"ok":true}' : typeof result === "string" ? result : JSON.stringify(result));

/** Codex's transcript notice as a line of the voice's transcript, or null. */
export function heardOf(params: unknown): Heard | null {
  const p = params as { delta?: unknown; role?: unknown } | null;
  if (!p || typeof p.delta !== "string" || !p.delta) return null;
  return { type: p.role === "user" ? "user" : "assistant", delta: p.delta };
}

export async function startCodexVoice(o: Drawer & VoiceApps & { sdp: string; prompt: string; resume: { role: "user" | "assistant"; text: string }[] }, standby?: VoiceStandby, account?: AbortSignal): Promise<{ sdp: string; sessionId: string; via: "codex"; calls: string }> {
  const id = randomUUID();
  const apps = codexApps(o, () => stopCodexVoice(id));
  const { rpc, threadId } = await (standby ? standby.take(o) : openDrawer(o)).catch(error => { apps.stop(); throw error; });
  if (account?.aborted) { apps.stop(); rpc.close(); throw new HttpError(409, "ChatGPT sign-in changed"); }
  const live: Live = { rpc, threadId, apps, calls: [], heard: [], open: new Map(), wake: null, seen: Date.now(), closed: false, idle: setInterval(() => { if (Date.now() - live.seen > IDLE_MS) stopCodexVoice(id); }, 15_000) };
  const wake = (): void => { live.wake?.(); live.wake = null; };
  rpc.onRequest(async (method, params) => {
    if (method !== "item/tool/call") throw new Error("Not allowed in a voice session");
    const p = params as { callId: string; tool: string; arguments: unknown };
    if (live.closed) return reply("The voice session ended", false);
    return new Promise<Reply>((resolve) => {
      const timer = setTimeout(() => { live.open.delete(p.callId); resolve(reply("The page did not answer", false)); }, CALL_MS);
      live.open.set(p.callId, (r) => { clearTimeout(timer); live.open.delete(p.callId); resolve(r); });
      live.calls.push({ id: p.callId, name: p.tool, args: p.arguments });
      wake();
    });
  });
  const answer = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new HttpError(502, "Voice did not start")), START_MS);
    rpc.onNotice((method, params) => {
      if ((params as { threadId?: unknown } | null)?.threadId !== threadId) return;
      if (method === "thread/realtime/sdp") { clearTimeout(timer); resolve(String((params as { sdp?: unknown }).sdp ?? "")); }
      else if (method === "thread/realtime/error") { clearTimeout(timer); reject(new HttpError(502, `Voice did not start: ${String((params as { message?: unknown }).message ?? "").split(". ")[0]}`)); }
      else if (method === "thread/realtime/transcript/delta") { const h = heardOf(params); if (h) { live.heard.push(h); wake(); } }
      else if (method === "thread/realtime/closed") stopCodexVoice(id);
    });
    rpc.onEnd(() => {
      clearTimeout(timer);
      reject(new HttpError(502, "Codex stopped"));
      // The page can still be polling a dead thread. Release its Apps watcher
      // and wake the poll so a reconnect starts with a fresh snapshot.
      stopCodexVoice(id);
    });
  });
  answer.catch(() => undefined);
  lives.set(id, live);
  try {
    const initialItems = o.resume.filter((t) => t.text.trim()).slice(-128).map((t) => ({ role: t.role, text: t.text.trim() }));
    const starting = rpc.request("thread/realtime/start", {
      threadId, outputModality: "audio", transport: { type: "webrtc", sdp: o.sdp }, version: "v3", prompt: o.prompt,
      includeStartupContext: false, voiceSessionId: id, ...(initialItems.length ? { initialItems } : {}),
    });
    const [sdp] = await Promise.all([answer, starting]);
    await apps.start(rpc, threadId);
    return { sdp, sessionId: id, via: "codex", calls: `/api/voice/codex/${id}` };
  } catch (e) {
    stopCodexVoice(id);
    throw e instanceof HttpError ? e : new HttpError(502, `Voice did not start: ${(e as Error).message}`);
  }
}

/** The page answers the calls it ran, and waits for the next ones, or for what Codex heard. */
export async function codexVoicePoll(id: string, answers: ToolAnswer[] = [], waitMs = POLL_MS): Promise<Polled> {
  const live = lives.get(id);
  if (!live) return { calls: [], heard: [], closed: true };
  live.seen = Date.now();
  for (const a of answers) live.open.get(a.id)?.(a.error ? reply(a.error, false) : reply(asText(live.apps.result(a.result)), true));
  if (!live.calls.length && !live.heard.length && !live.closed) {
    await new Promise<void>((resolve) => { const t = setTimeout(resolve, waitMs); live.wake = () => { clearTimeout(t); resolve(); }; });
    live.wake = null;
  }
  live.seen = Date.now();
  return { calls: live.calls.splice(0), heard: live.heard.splice(0), ...(live.closed ? { closed: true as const } : {}) };
}

/** Text for the voice: typed by the owner, a note for it alone, or words for it to say. */
export type Said = { role: "user" | "developer" | "speech"; text: string };

export async function codexVoiceText(id: string, said: Said): Promise<boolean> {
  const live = lives.get(id);
  const text = typeof said?.text === "string" ? said.text.trim().slice(0, 4000) : "";
  if (!live || live.closed || !live.threadId || !text) return false;
  live.seen = Date.now();
  if (said.role === "speech") await live.rpc.request("thread/realtime/appendSpeech", { threadId: live.threadId, text });
  else await live.rpc.request("thread/realtime/appendText", { threadId: live.threadId, text, role: said.role === "developer" ? "developer" : "user" });
  return true;
}

/** Ends the session and Codex with it. Safe to call more than once. */
export function stopCodexVoice(id: string): void {
  const live = lives.get(id);
  if (!live || live.closed) return;
  live.closed = true;
  live.apps.stop();
  lives.delete(id);
  clearInterval(live.idle);
  for (const done of [...live.open.values()]) done(reply("The voice session ended", false));
  live.wake?.();
  const end = () => live.rpc.close();
  if (live.threadId && !live.rpc.closed) void live.rpc.request("thread/realtime/stop", { threadId: live.threadId }).catch(() => undefined).finally(end);
  else end();
  setTimeout(end, 3000).unref?.();
}

export const codexVoices = (): number => lives.size;
