// Whether the ChatGPT sign-in can open live voice (plan/07-stage-voice-canvas.md). Codex has live voice
// (`thread/realtime/*`), but today it opens only with an API key. Opal asks rather than assumes: it starts a
// short text session on the subscription and takes `started` as yes, an error as no. The answer is kept,
// and asked again after a sign-in changes.
import { readAccount } from "./codex-account.ts";
import { openCodexRpc, type CodexRpc } from "./codex-rpc.ts";
import { bundledCodex } from "./codex-sign-in.ts";

const KEPT_MS = 6 * 60 * 60_000;
const WAIT_MS = 15_000;
/** An error soon after `started` still means no. */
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
      if (method === "thread/realtime/started" && !started) { started = true; clearTimeout(timer); setTimeout(() => resolve(true), settleMs); }
    });
  });
}

async function ask(command: string[]): Promise<boolean> {
  const rpc = await openCodexRpc(command).catch(() => null);
  if (!rpc) return false;
  try {
    if (!readAccount(await rpc.request("account/read", { refreshToken: false }))) return false;
    const { thread } = await rpc.request<{ thread: { id: string } }>("thread/start", { ephemeral: true, sandbox: "read-only", approvalPolicy: "never" });
    const answer = realtimeAnswer(rpc, () => thread.id);
    await rpc.request("thread/realtime/start", { threadId: thread.id, outputModality: "text", transport: { type: "websocket" }, includeStartupContext: false, prompt: "Say nothing." });
    const yes = await answer;
    if (yes) await rpc.request("thread/realtime/stop", { threadId: thread.id }).catch(() => undefined);
    return yes;
  } catch {
    return false;
  } finally {
    rpc.close();
  }
}

let known: { at: number; value: Promise<boolean> } | null = null;
let last = false;
/** True when live voice opens on the ChatGPT sign-in, so no OpenAI key is needed to talk. */
export function codexLive(command: string[] | null = bundledCodex()): Promise<boolean> {
  if (!command || (process.env.VITEST && !process.env.CODEX_HOME)) return Promise.resolve(false);
  if (!known || Date.now() - known.at > KEPT_MS) known = { at: Date.now(), value: ask(command).then((yes) => (last = yes)) };
  return known.value;
}
/** The last answer, without asking. False until there is one. */
export const codexLiveNow = (): boolean => last;
export const forgetCodexLive = (): void => { known = null; last = false; };
