// A spoken turn in This Mac mode. The page captures these labels when the transcript is ready.
export type LocalVoiceTurn = { id: string; thread: string; page: string; focus: string; record: string };
export type VoiceLine = { kind: "answer" | "interim"; text: string };
