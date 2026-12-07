// The voice session is created through the daemon. There is no client token: the key stays here.
// The page posts its WebRTC offer; the daemon adds the session config and returns OpenAI's answer.
// With no key, and a ChatGPT sign-in that opens live voice, the offer goes through Codex instead (codex-voice.ts).
import { mannerLine } from "@egg/schema";
import { personalityNow } from "../hatchlings/character.ts";
import { HttpError } from "../http/router.ts";
import { codexLive } from "../runs/codex-live.ts";
import { bundledCodex } from "../runs/codex-sign-in.ts";
import type { Services } from "../services.ts";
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
type Options = { model?: string; drawerModel?: string; hatchlingName?: string; manner?: string; eggSummary?: string; helperJobs?: string; resume?: Turn[]; delegation?: "responses" | "client" };
type Voice = { buildSessionConfig: (o: Options) => unknown; voiceInstructions: (o: Options) => string; drawerInstructions: (jobs?: string) => string; PAGE_TOOLS: PageTool[] };
export type VoiceSession = { sdp: string; sessionId: string; via?: "codex"; calls?: string };

/** True when there is a way to talk live: an OpenAI key, or a ChatGPT sign-in that opens it. */
export const liveVoiceOpen = async (s: Services): Promise<boolean> => !!s.keys.openai || await codexLive();

export async function createVoiceSession(s: Services, sdp: string, resume: Turn[] = [], delegation: "responses" | "client" = "responses"): Promise<VoiceSession> {
  const command = s.keys.openai ? null : bundledCodex();
  if (!s.keys.openai && !(command && await codexLive(command))) throw new Error("Add an OpenAI key in settings to talk by voice");
  const voice = (await import("@egg/voice/node")) as Voice;
  const def = s.egg.definition;
  const first = def.hatchlings.h_first;
  const eggSummary = `Workspace "${def.egg.name}". Collections: ${Object.values(def.collections).map((c) => `${c.name} (${c.id})`).join(", ") || "none yet"}. Pages: ${Object.values(def.pages).map((p) => `${p.title} (${p.id})`).join(", ") || "none yet"}. Opal and helpers: ${Object.values(def.hatchlings).map((h) => `${s.talks.name(h.id)} (${h.id})`).join(", ")}.`;
  const helperJobs = "Helper jobs: " + Object.values(def.hatchlings).map(h => `${s.talks.name(h.id)} (${h.id}): ${h.job}`).join("\n");
  const options: Options = { model: s.settings.models.voice, drawerModel: s.settings.models.drawer, hatchlingName: first?.name ?? undefined, manner: first ? mannerLine(personalityNow(s, first)) : "", eggSummary, helperJobs, resume, delegation };
  if (!s.keys.openai) return startCodexVoice({ command: command!, sdp, prompt: voice.voiceInstructions(options), drawer: voice.drawerInstructions(helperJobs), tools: voice.PAGE_TOOLS, resume, cwd: s.egg.dir });
  const session = voice.buildSessionConfig(options);
  const res = await fetch("https://api.openai.com/v1/live/sessions", {
    method: "POST", headers: { authorization: `Bearer ${s.keys.openai}`, "content-type": "application/json" },
    body: JSON.stringify({ session, transport: { type: "webrtc", sdp } }), signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new HttpError(res.status === 401 || res.status === 429 ? 402 : 502, voiceError(res.status, await res.text()));
  const json = (await res.json()) as { session: { id: string }; transport: { sdp: string } };
  return { sdp: json.transport.sdp, sessionId: json.session.id };
}
