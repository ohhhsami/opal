import type { Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { voiceCue } from "./cue.ts";
import { heardLine, hostedTurn } from "./turn.ts";
import { voiceTopic } from "./topic.ts";
import { createVoiceSession } from "./session.ts";
import { codexVoicePoll, codexVoiceText, stopCodexVoice, type Said, type ToolAnswer } from "./codex-voice.ts";

export function voiceRoutes(r: Router, s: () => Services): void {
  r.post("/api/thinker", async c => hostedTurn(s(), await c.body()));
  r.post("/api/voice/cue", async c => {
    const { text, previous } = await c.body();
    if (typeof text !== "string") return { cue: null };
    return { cue: await voiceCue(s().judge, text, typeof previous === "string" ? previous : "") };
  });
  r.post("/api/voice/topic", async c => {
    const { from, text, previous } = await c.body<{ from: string; text: string; previous?: string }>();
    return { target: await voiceTopic(s().egg.definition, s().judge, from, text, previous) };
  });
  r.post("/api/voice/heard/:id", c => heardLine(s(), c.params.id!));
  r.post("/api/voice/session", async (c) => { const b = await c.body<{ sdp: string; resume?: { role: "user" | "assistant"; text: string }[]; delegation?: "responses" | "client" }>(); return createVoiceSession(s(), b.sdp, b.resume, b.delegation); });
  // Live voice through Codex: the page runs the tools Codex calls, answers here, and waits for the next.
  r.post("/api/voice/codex/:id", async (c) => { const b = await c.body<{ answers?: ToolAnswer[] }>().catch(() => ({} as { answers?: ToolAnswer[] })); return codexVoicePoll(c.params.id!, Array.isArray(b.answers) ? b.answers : []); });
  r.post("/api/voice/codex/:id/text", async (c) => ({ ok: await codexVoiceText(c.params.id!, await c.body<Said>()).catch(() => false) }));
  r.post("/api/voice/codex/:id/stop", (c) => { stopCodexVoice(c.params.id!); return { ok: true }; });
}
