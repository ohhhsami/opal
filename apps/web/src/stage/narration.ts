// GPT-Live says one sentence per thinker reply. Which bubbles are a reply, where one reply ends, and its first sentence.
import type { VoiceSession } from "@egg/voice";
import { isDialogue, type Bubble } from "@egg/schema";

const LEAD_MAX = 240;

/** The first sentence, for the voice to say; the rest, for it to know. */
export function leadOf(text: string): { lead: string; rest: string } {
  const clean = text.replace(/```[\s\S]*?```/g, " ").replace(/<\/?canvas>/gi, " ").replace(/\s+/g, " ").trim();
  const end = clean.slice(0, LEAD_MAX).search(/[.!?](\s|$)/);
  const lead = end >= 0 ? clean.slice(0, end + 1) : clean.slice(0, LEAD_MAX);
  return { lead, rest: clean.slice(lead.length).trim() };
}

/** The bubbles of one reply land together. A later one on the same run is a new reply. */
const SAME_REPLY_MS = 3000;
/** Older than this, a bubble is history, not a reply. */
const FRESH_MS = 5000;

/** A thinker's reply, as opposed to the voice's own words or an update. */
export const narrated = (b: Bubble): boolean =>
  b.who === "hatchling" && !b.mark && !!b.text.trim() && (!!b.requestedReply || (isDialogue(b) && !!b.run));

/** Takes the floor's hatchling and its bubbles on every change; calls `say` once per new reply and `know` for the rest. */
export function narrator(say: (lead: string, rest: string) => void, know: (text: string) => void, now = () => Date.now()) {
  let who: string | null = null;
  let since = 0;
  let list: Bubble[] | null = null;
  let known = new Set<string>();
  const replies = new Map<string, number>();
  return (floor: string, bubbles: Bubble[]): void => {
    if (floor !== who) {
      who = floor;
      since = now();
      list = bubbles;
      known = new Set(bubbles.map((b) => b.id));
      return;
    }
    if (bubbles === list) return;
    list = bubbles;
    const t = now();
    for (const b of bubbles) {
      if (known.has(b.id)) continue;
      const at = Date.parse(b.at);
      if (!narrated(b) || at < since || t - at > FRESH_MS) continue;
      const key = b.run ?? b.id;
      const first = replies.get(key);
      if (first !== undefined && at - first < SAME_REPLY_MS) { know(b.text); continue; }
      replies.set(key, at);
      const { lead, rest } = leadOf(b.text);
      say(lead, rest);
    }
    known = new Set(bubbles.map((b) => b.id));
    for (const [key, at] of replies) if (t - at > 60_000) replies.delete(key);
  };
}

/** How long a session let go of may go on saying what it was saying, the silence that means it is done, and its fade. */
const SAY_OUT_MS = 10_000, QUIET_MS = 600, FADE_MS = 800;
/** A session let go of while it speaks: deaf and unheeded, it is closed once it falls quiet, or fades out at the limit. */
export async function sayOut(s: VoiceSession): Promise<void> {
  s.setMuted(true);
  const start = Date.now();
  let loud = start;
  while (Date.now() - start < SAY_OUT_MS && Date.now() - loud < QUIET_MS) {
    if (s.outLevel() > 0.06) loud = Date.now();
    await new Promise((r) => setTimeout(r, 80));
  }
  await s.close({ fadeMs: FADE_MS });
}
