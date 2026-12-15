// Whether the ChatGPT sign-in can open live voice (plan/28-cloud-sign-in.md). Codex has live voice
// (`thread/realtime/*`): on WebRTC it goes through the ChatGPT sign-in, on a websocket only through an API key.
// Opal asks rather than assumes: it offers a WebRTC session the way the voice does, takes Codex's answer (or
// `started`) as yes and an error as no, and stops there. The answer is kept, and asked again after a sign-in changes.
import { readAccount } from "./codex-account.ts";
import { liveProbeOffer } from "./codex-live-offer.ts";
import { openCodexRpc, type CodexRpc } from "./codex-rpc.ts";
import { bundledCodex } from "./codex-sign-in.ts";

const KEPT_MS = 6 * 60 * 60_000;
const WAIT_MS = 15_000;
/** An error soon after the answer still means no. */
const SETTLE_MS = 1500;

type Threaded = { threadId?: unknown };

/** Waits for the session on `threadId` to start, or not. Listen before asking it to start. */
export function realtimeAnswer(rpc: Pick<CodexRpc, "onNotice">, threadId: () => string | null, waitMs = WAIT_MS, settleMs = SETTLE_MS): Promise<boolean> {
  return new Promise((resolve) => {
    let started = false;
    const done = (yes: boolean): void => { clearTimeout(timer); resolve(yes); };
    const timer = setTimeout(() => done(false), waitMs);
    rpc.onNotice((method, params) => {
      if ((params as Threaded | null)?.threadId !== threadId()) return;
      if (method === "thread/realtime/error" || method === "thread/realtime/closed") return done(false);
      if ((method === "thread/realtime/sdp" || method === "thread/realtime/started") && !started) { started = true; clearTimeout(timer); setTimeout(() => resolve(true), settleMs); }
    });
  });
}

async function ask(command: string[], signal: AbortSignal): Promise<boolean> {
  const rpc = await openCodexRpc(command).catch(() => null);
  if (!rpc) return false;
  const stop = () => rpc.close();
  const deadline = setTimeout(stop, 25_000);
  signal.addEventListener("abort", stop, { once: true });
  try {
    if (signal.aborted || !readAccount(await rpc.request("account/read", { refreshToken: false }))) return false;
    const { thread } = await rpc.request<{ thread: { id: string } }>("thread/start", { ephemeral: true, sandbox: "read-only", approvalPolicy: "never" });
    const answer = realtimeAnswer(rpc, () => thread.id);
    await rpc.request("thread/realtime/start", { threadId: thread.id, outputModality: "audio", transport: { type: "webrtc", sdp: liveProbeOffer() }, version: "v3", includeStartupContext: false, prompt: "Say nothing." });
    const yes = await answer;
    if (yes) await rpc.request("thread/realtime/stop", { threadId: thread.id }).catch(() => undefined);
    return yes;
  } catch {
    return false;
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener("abort", stop);
    rpc.close();
  }
}

let known: { at: number; value: Promise<boolean>; answer?: boolean } | null = null;
let account = new AbortController();
export const liveAccount = () => account.signal;

/** The check belongs to this sign-in. Even a late answer cannot grant access to the next one. */
export function codexLive(command: string[] | null = bundledCodex()): Promise<boolean> {
  if (!command || (process.env.VITEST && !process.env.CODEX_HOME)) return Promise.resolve(false);
  if (!known || Date.now() - known.at > KEPT_MS) {
    const value = ask(command, account.signal).then(yes => {
      if (known?.value !== value) return false;
      known.answer = yes;
      return yes;
    });
    known = { at: Date.now(), value };
  }
  return known.value;
}
/** A pending check lets the page try Live. The session route awaits the actual result. */
export const canTryCodexLive = (): boolean => !!known && known.answer !== false;
export function forgetCodexLive(): void {
  known = null;
  account.abort();
  account = new AbortController();
}
