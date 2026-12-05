// A spoken turn in This Mac mode. The page captures these labels when the transcript is ready.
import type { VoiceCue } from "./voice-cues.ts";

export type LocalVoiceTurn = { id: string; thread: string; page: string; focus: string; screen?: string; record: string; receipt?: VoiceCue };
export type VoiceLine = { kind: "answer" | "interim"; text: string };
