// Bridge the interval between playback starting and the submitted turn appearing in history.
import { VOICE_CUES, type Bubble, type VoiceCue } from "@egg/schema";
import type { Mouth } from "./mouth.ts";
import { useSyncExternalStore } from "react";

let caption: { id: string; scope: string; text: string } | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };
const current = () => caption;
function notify() { for (const listener of listeners) listener(); }

export function clearReceiptCaption() {
  clearTimeout(expiry);
  if (!caption) return;
  caption = null;
  notify();
}

export function playReceiptCaption(cue: VoiceCue, scope: string, mouth: Pick<Mouth, "cue"> | null, accepted = false) {
  const audible = mouth?.cue(cue) ?? false;
  if (!audible && !accepted) return false;
  clearTimeout(expiry);
  caption = { id: crypto.randomUUID(), scope, text: VOICE_CUES[cue].text };
  notify();
  expiry = setTimeout(clearReceiptCaption, 5000);
  return true;
}
export const receiptTurnId = () => caption?.id;

export function useReceiptCaption(stored: Bubble[], scope: string | null) {
  const live = useSyncExternalStore(subscribe, current);
  return live && live.scope === scope && !stored.some(b => b.voiceTurn === live.id && b.receipt) ? live.text : "";
}
