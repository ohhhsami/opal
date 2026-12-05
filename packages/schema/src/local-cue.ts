import type { VoiceCue } from "./voice-cues.ts";

// A few unambiguous English phrases for a missing or slow decision provider.
export function localCue(transcript: string): VoiceCue | null {
  const text = transcript.toLowerCase().trim().replace(/’/g, "'").replace(/[.!]+$/, "").trim();
  if (/[?;]|\b(?:but|except|although|unless)\b/.test(text)) return null;
  if (/^(?:yes please|sounds good|go ahead|okay|agreed)$/.test(text)) return "agreement";
  if (/^(?:thanks|thank you)(?: so much| very much)?$/.test(text)) return "thanks";
  if (/^(?:this|that|it)(?: is|'s) (?:so |really )?frustrating$/.test(text)
      || /^(?:it|that|this) (?:didn't|did not) (?:work|appear|show up)$/.test(text)) return "complaint";
  if (/^i(?: am|'m) (?:so |really )?(?:worried|stressed)(?: about .+)?$/.test(text)) return "worry";
  if (/^i(?: am|'m) (?:really |so )?disappointed(?: (?:about|with) .+)?$/.test(text)) return "disappointment";
  if (/^(?:i got promoted|we did it|i got the job)$/.test(text)) return "celebration";
  if (/^(?:actually,? )?i meant .+/.test(text)) return "correction";
  if (/^i(?: prefer|'d prefer| would prefer) .+/.test(text)) return "preference";
  if (/^(?:please )?(?:move|add|create|show|schedule|open|rename|remind|remove|change|save|make)\s+\S/.test(text)) return "request";
  return null;
}
