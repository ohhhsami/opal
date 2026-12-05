// A spoken turn in This Mac mode. The page captures these labels when the transcript is ready.
import type { SavedVoiceCue } from "./voice-cues.ts";

export type LocalVoiceTurn = { id: string; thread: string; page: string; focus: string; screen?: string; record: string; receipt?: SavedVoiceCue };
export type VoiceLine = { kind: "answer" | "interim"; text: string };

/** Older playback receipts predate the timestamp. */
export type PlayedVoiceLine = VoiceLine & { at?: string };
