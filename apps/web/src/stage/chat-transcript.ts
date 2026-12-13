// The user bubble owns the quick line that played. Expand it for display only, so reopening
// history or receiving the playback receipt never sends that line through speech again.
import { isDialogue, savedVoiceCueText, type Bubble } from "@egg/schema";

/** Keep both histories readable when many updates arrive between two human messages. */
export function recentBubbles(bubbles: Bubble[], limit = 80): Bubble[] {
  let dialogue = 0, updates = 0;
  return bubbles.toReversed().filter(b => (isDialogue(b) || b.requestedReply) ? ++dialogue <= limit : ++updates <= limit).reverse();
}

export function isChatUpdate(b: Bubble): boolean {
  // A pair or group talk is the place someone opens to read the helpers' messages.
  return !b.requestedReply && !isDialogue(b) && !(b.source === "message" && (b.talk?.startsWith("p.") || b.talk?.startsWith("g_")));
}

const words = (line: string) => line.trim().toLowerCase().replace(/\s+/gu, " ").replace(/[.!?]+$/u, "");

export function chatTranscript(bubbles: Bubble[], speaker: string): Bubble[] {
  const transcript: Bubble[] = [];
  const heard = new Map<string, Set<string>>();
  for (const bubble of bubbles) {
    if (bubble.personalView && !bubble.personalOriginal && bubble.text.endsWith("?")) continue;
    const lines = bubble.voiceTurn ? heard.get(bubble.voiceTurn) : undefined;
    if (bubble.who === "hatchling" && lines?.has(words(bubble.text)) && !bubble.personalView && !bubble.setupGuide && !bubble.attachments?.length && !bubble.mark) continue;
    transcript.push(bubble);
    if (bubble.who !== "user" || (!bubble.receipt && !bubble.spokenReply)) continue;
    const shown = new Set<string>();
    const append = (suffix: string, text: string, at = bubble.at) => {
      if (shown.has(words(text))) return;
      shown.add(words(text));
      transcript.push({ source: bubble.source, id: bubble.id + suffix, who: "hatchling", hatchling: speaker, at, text, talk: bubble.talk });
    };
    const receipt = savedVoiceCueText(bubble.receipt);
    if (receipt) append("-receipt", receipt);
    if (bubble.spokenReply) append("-spoken", bubble.spokenReply.text, bubble.spokenReply.at);
    if (bubble.voiceTurn) heard.set(bubble.voiceTurn, shown);
  }
  return transcript;
}
