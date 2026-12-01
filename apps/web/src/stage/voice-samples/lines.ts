// What the voice picker says to show a tone: a few greetings and one whole sentence.
export const VOICE_SAMPLES = [
  { id: "hi", text: "Hi! I'm so happy to see you." },
  { id: "morning", text: "Good morning!" },
  { id: "back", text: "Welcome back!" },
  { id: "built", text: "I built the tracker you asked for, and your orders are all in one place now." },
] as const;
export type VoiceSampleId = (typeof VOICE_SAMPLES)[number]["id"];
