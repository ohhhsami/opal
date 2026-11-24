// The voice session is created through the daemon. There is no client token: the key stays here.
// The page posts its WebRTC offer; the daemon adds the session config and returns OpenAI's answer.
import type { Services } from "../services.ts";

type Turn = { role: "user" | "assistant"; text: string };
type Builder = (o: { model?: string; drawerModel?: string; hatchlingName?: string; eggSummary?: string; resume?: Turn[]; delegation?: "responses" | "client" }) => unknown;

export async function createVoiceSession(s: Services, sdp: string, resume: Turn[] = [], delegation: "responses" | "client" = "responses"): Promise<{ sdp: string; sessionId: string }> {
  if (!s.keys.openai) throw new Error("Add an OpenAI key in settings to talk by voice");
  const { buildSessionConfig } = (await import("@egg/voice/node")) as { buildSessionConfig: Builder };
  const def = s.egg.definition;
  const first = def.hatchlings.h_first;
  const eggSummary = `Egg "${def.egg.name}". Collections: ${Object.values(def.collections).map((c) => `${c.name} (${c.id})`).join(", ") || "none yet"}. Pages: ${Object.values(def.pages).map((p) => `${p.title} (${p.id})`).join(", ") || "none yet"}.`;
  const session = buildSessionConfig({ model: s.settings.models.voice, drawerModel: s.settings.models.drawer, hatchlingName: first?.name ?? undefined, eggSummary, resume, delegation });
  const res = await fetch("https://api.openai.com/v1/live/sessions", {
    method: "POST", headers: { authorization: `Bearer ${s.keys.openai}`, "content-type": "application/json" },
    body: JSON.stringify({ session, transport: { type: "webrtc", sdp } }), signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Voice did not start (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { session: { id: string }; transport: { sdp: string } };
  return { sdp: json.transport.sdp, sessionId: json.session.id };
}
