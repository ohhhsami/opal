// Short audible receipts for the local voice. IDs also name the recorded clips.
export const VOICE_CUES = {
  request: { text: "Got it.", description: "A clear request to do something." },
  agreement: { text: "Okay.", description: "The user agrees to a suggestion or confirms a choice." },
  preference: { text: "Understood.", description: "The user expresses a preference or constraint." },
  correction: { text: "Thanks for clarifying.", description: "The user corrects a misunderstanding or supplies a clarification." },
  complaint: { text: "I hear you.", description: "The user is frustrated or complaining about an experience." },
  worry: { text: "That sounds stressful.", description: "The user shares a worry or describes something personally stressful." },
  disappointment: { text: "That’s disappointing.", description: "The user shares a setback or disappointment." },
  celebration: { text: "That’s great to hear.", description: "The user shares genuinely good news or celebrates a success." },
  thanks: { text: "You’re welcome.", description: "The user sincerely thanks the assistant." },
} as const;

export type VoiceCue = keyof typeof VOICE_CUES;
export const isVoiceCue = (id: unknown): id is VoiceCue => typeof id === "string" && Object.hasOwn(VOICE_CUES, id);
