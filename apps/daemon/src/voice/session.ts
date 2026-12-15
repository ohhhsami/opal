// The voice session is created through the daemon. There is no client token: the key stays here.
// The page posts its WebRTC offer; the daemon adds the session config and returns OpenAI's answer.
// With no key, and a ChatGPT sign-in that opens live voice, the offer goes through Codex instead (codex-voice.ts).
import { appRevision, appStatus } from "../cloud/app-access.ts";
import { mannerLine, type AppStatus } from "@egg/schema";
import { personalityNow } from "../hatchlings/character.ts";
import { HttpError } from "../http/router.ts";
import { canTryCodexLive, codexLive, liveAccount } from "../runs/codex-live.ts";
import { bundledCodex } from "../runs/codex-sign-in.ts";
import type { Services } from "../services.ts";
import { VoiceStandby } from "./codex-thread.ts";
import { startCodexVoice, type PageTool } from "./codex-voice.ts";

/** Why OpenAI said no, in a few plain words. Its own sentence when there is one, never a block of JSON. */
export function voiceError(status: number, body: string): string {
  let said = "";
  let code = "";
  try { const e = (JSON.parse(body) as { error?: { message?: string; code?: string; type?: string } }).error; said = e?.message ?? ""; code = e?.code ?? e?.type ?? ""; } catch { /* not JSON */ }
  if (status === 401) return "OpenAI did not accept the key. Check it in settings.";
  if (/credit|quota|billing/i.test(`${code} ${said}`)) return "Your OpenAI account has no credits left. Add credits at platform.openai.com.";
  if (status === 429) return "OpenAI is limiting requests right now. Try again in a moment.";
  if (status === 403 || status === 404) return `OpenAI will not open a voice session for this key${said ? `: ${said.split(". ")[0]}` : ""}.`;
  return `Voice did not start${said ? `: ${said.split(". ")[0]}` : ` (${status})`}.`;
}

type Turn = { role: "user" | "assistant"; text: string };
type Options = { appFacts: string; model?: string; drawerModel?: string; hatchlingName?: string; manner?: string; eggSummary?: string; helperJobs?: string; resume?: Turn[]; delegation?: "responses" | "client" };
type Voice = { buildSessionConfig: (o: Options) => unknown; voiceInstructions: (o: Options) => string; drawerInstructions: (jobs?: string, appFacts?: string) => string; PAGE_TOOLS: PageTool[] };
export type VoiceSession = { sdp: string; sessionId: string; via?: "codex"; calls?: string; apps: AppStatus };

const jobsOf = (s: Services) => "Helper jobs: " + Object.values(s.egg.definition.hatchlings).map(h => `${s.talks.name(h.id)} (${h.id}): ${h.job}`).join("\n");

/** Start the access check and the empty Codex thread together, whichever voice is selected. */
export class LivePreparation {
  readonly threads = new VoiceStandby();
  private timer?: ReturnType<typeof setInterval>;
  private account?: AbortSignal;

  sync(s: Services, chatgpt: boolean): void {
    const command = chatgpt && !s.keys.openai ? bundledCodex() : null;
    if (!command) return this.stop();
    const account = liveAccount();
    if (!this.timer) {
      this.account = account;
      account.addEventListener("abort", this.stop, { once: true });
      // The sign-in terminal invalidates this account. Recheck the cached result and the spare
      // without launching a new login-status process on every tick.
      this.timer = setInterval(() => this.sync(s, true), 60_000);
      this.timer.unref();
    }
    const check = codexLive(command);
    void check.then(ok => { if (!ok && this.account === account) this.threads.clear(); });
    if (!canTryCodexLive()) return;
    void Promise.all([import("@egg/voice/node"), appStatus(s)]).then(([voice, apps]) => {
      if (this.account !== account || !canTryCodexLive() || apps.revision !== appRevision(s)) return;
      // The standby key includes the drawer prompt. A new sign-in retires the old spare (E9).
      this.threads.prepare({ command, cwd: s.egg.dir, drawer: voice.drawerInstructions(jobsOf(s), apps.facts), tools: voice.PAGE_TOOLS });
    }).catch(() => { /* retry on the next check or start */ });
  }

  stop = () => {
    this.account?.removeEventListener("abort", this.stop);
    this.account = undefined;
    clearInterval(this.timer);
    this.timer = undefined;
    this.threads.clear();
  };
}

export async function createVoiceSession(s: Services, sdp: string, resume: Turn[] = [], delegation: "responses" | "client" = "responses"): Promise<VoiceSession> {
  const account = liveAccount();
  const command = s.keys.openai ? null : bundledCodex();
  if (!s.keys.openai && !(command && await codexLive(command))) throw new Error("Add an OpenAI key in settings to talk by voice");
  const voice = (await import("@egg/voice/node")) as Voice;
  const def = s.egg.definition;
  const first = def.hatchlings.h_first;
  const eggSummary = `Workspace "${def.egg.name}". Collections: ${Object.values(def.collections).map((c) => `${c.name} (${c.id})`).join(", ") || "none yet"}. Pages: ${Object.values(def.pages).map((p) => `${p.title} (${p.id})`).join(", ") || "none yet"}. Opal and helpers: ${Object.values(def.hatchlings).map((h) => `${s.talks.name(h.id)} (${h.id})`).join(", ")}.`;
  const helperJobs = jobsOf(s);
  let apps = await appStatus(s);
  // An account change can invalidate a read before the Codex subscription exists.
  if (apps.revision !== appRevision(s)) apps = await appStatus(s);
  const options: Options = { appFacts: apps.facts, model: s.settings.models.voice, drawerModel: s.settings.models.drawer, hatchlingName: first?.name ?? undefined, manner: first ? mannerLine(personalityNow(s, first)) : "", eggSummary, helperJobs, resume, delegation };
  if (account.aborted && !s.keys.openai) throw new Error("ChatGPT sign-in changed");
  if (!s.keys.openai) {
    const opened = await startCodexVoice({
      command: command!, sdp, apps, prompt: voice.voiceInstructions(options), drawer: voice.drawerInstructions(helperJobs, apps.facts),
      tools: voice.PAGE_TOOLS, resume, cwd: s.egg.dir,
      watchApps: push => s.egg.stream.subscribe(event => { if (event.type === "apps") push(event.status); }),
    }, s.livePreparation.threads, account);
    return { ...opened, apps };
  }
  const session = voice.buildSessionConfig(options);
  const res = await fetch("https://api.openai.com/v1/live/sessions", {
    method: "POST", headers: { authorization: `Bearer ${s.keys.openai}`, "content-type": "application/json" },
    body: JSON.stringify({ session, transport: { type: "webrtc", sdp } }), signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new HttpError(res.status === 401 || res.status === 429 ? 402 : 502, voiceError(res.status, await res.text()));
  const json = (await res.json()) as { session: { id: string }; transport: { sdp: string } };
  return { sdp: json.transport.sdp, sessionId: json.session.id, apps };
}
