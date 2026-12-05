// The user bubble owns the quick line that played. Expand it for display only, so reopening
// history or receiving the playback receipt never sends that line through speech again.
import { isDialogue, type Bubble } from "@egg/schema";

/** Keep both histories readable when many updates arrive between two human messages. */
export function recentBubbles(bubbles: Bubble[], limit = 80): Bubble[] {
  let dialogue = 0, updates = 0;
  return bubbles.toReversed().filter(b => isDialogue(b) ? ++dialogue <= limit : ++updates <= limit).reverse();
}

export function isChatUpdate(b: Bubble): boolean {
  // A pair or group talk is the place someone opens to read the helpers' messages.
  return !isDialogue(b) && !(b.source === "message" && (b.talk?.startsWith("p.") || b.talk?.startsWith("g_")));
}

const words = (line: string) => line.trim().toLowerCase().replace(/\s+/gu, " ").replace(/[.!?]+$/u, "");

export function chatTranscript(bubbles: Bubble[], speaker: string): Bubble[] {
  const transcript: Bubble[] = [];
  const heard = new Map<string, string>();
  for (const bubble of bubbles) {
    if (bubble.who === "hatchling" && bubble.voiceTurn && heard.get(bubble.voiceTurn) === words(bubble.text) && !bubble.attachments?.length && !bubble.mark) continue;
    transcript.push(bubble);
    if (bubble.who !== "user" || !bubble.spokenReply) continue;
    const text = bubble.spokenReply.text;
    transcript.push({ source: bubble.source, id: bubble.id + "-spoken", who: "hatchling", hatchling: speaker, at: bubble.at, text, talk: bubble.talk });
    if (bubble.voiceTurn) heard.set(bubble.voiceTurn, words(text));
  }
  return transcript;
}
