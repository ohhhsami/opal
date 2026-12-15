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

// Only the live voice posts plain, unlinked lines to Opal's thread. Keep the original transcript
// intact and collapse consecutive lookup promises for display, including while the next one streams.
function voiceLine(b: Bubble): boolean {
  return b.who === "hatchling" && b.hatchling === "h_first" && isDialogue(b) && !b.talk && !b.run && !b.voiceTurn
    && !b.requestedReply && !b.mark && !b.setupGuide && !b.personalView && !b.attachments?.length;
}

function lookupPromise(text: string): boolean {
  const line = text.trim().replaceAll("’", "'").replace(/[.!…]+$/, "");
  if (/[.?!:;—]|\b(?:but|however|found|confirmed|failed|cannot|can't|need to|must)\b/i.test(line)) return false;
  if (/,(?! (?:i'll|i will) (?:show|tell|let|update) you\b)/i.test(line)) return false;
  return /^(?:i'll|i will|let me) (?:check|look up|look into|pull up|find out)\b/i.test(line)
    || /^(?:i'm|i am|still) (?:still )?(?:checking|looking up|looking into)\b/i.test(line);
}

export function repeatsLookup(previous: Bubble | undefined, text: string): boolean {
  return !!previous && voiceLine(previous) && lookupPromise(previous.text) && lookupPromise(text);
}

export function chatTranscript(bubbles: Bubble[], speaker: string): Bubble[] {
  const transcript: Bubble[] = [];
  const heard = new Map<string, Set<string>>();
  for (const bubble of bubbles) {
    if (voiceLine(bubble) && repeatsLookup(transcript.at(-1), bubble.text)) continue;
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
