// The judge chooses the use case. The page rotates through its recordings.
export const VOICE_CUE_GROUPS = {
  neutral: {
    description: "Attentive listening. A statement, mixed feeling, unfamiliar topic, or any turn where another reaction would presume too much.",
    lines: ["I hear you.", "I’m following.", "I’m listening.", "I see.", "Got it."],
  },
  question: {
    description: "The user asks for an explanation, information, advice or a judgment.",
    lines: ["Let me think.", "Let’s see.", "One second.", "Give me a moment.", "Let me think that through."],
  },
  greeting: {
    description: "The user greets the assistant or starts a social exchange.",
    lines: ["Hi there.", "Hello!", "Hey there.", "Hi!", "Hey!"],
  },
  request: {
    description: "A clear request to do something.",
    lines: ["Got it.", "On it.", "Sure thing.", "Okay, got it.", "I’ll take a look."],
  },
  agreement: {
    description: "The user agrees to a suggestion or confirms a choice.",
    lines: ["Okay.", "Sounds good.", "All right.", "Great.", "Okay, then."],
  },
  preference: {
    description: "The user expresses a preference or constraint.",
    lines: ["Understood.", "I’ll keep that in mind.", "That helps.", "Got it, thanks.", "Okay, I hear you."],
  },
  correction: {
    description: "The user corrects a misunderstanding or supplies a clarification.",
    lines: ["Thanks for clarifying.", "I see what you mean.", "Thanks for the correction.", "That clears it up.", "Thanks for pointing that out."],
  },
  complaint: {
    description: "The user is frustrated or complaining about an experience.",
    lines: ["I hear you.", "That sounds frustrating.", "I can hear the frustration.", "That sounds annoying.", "I get why that bothers you."],
  },
  worry: {
    description: "The user shares a worry or describes something personally stressful.",
    lines: ["That sounds stressful.", "That sounds tough.", "That’s a lot to carry.", "I hear your concern.", "That sounds unsettling."],
  },
  disappointment: {
    description: "The user shares a setback or disappointment.",
    lines: ["That’s disappointing.", "That’s a letdown.", "That’s a shame.", "I’m sorry to hear that.", "That’s rough."],
  },
  celebration: {
    description: "The user shares genuinely good news or celebrates a success.",
    lines: ["That’s great to hear.", "That’s wonderful!", "That’s great!", "I’m happy for you!", "That’s lovely news."],
  },
  thanks: {
    description: "The user sincerely thanks the assistant.",
    lines: ["You’re welcome.", "Anytime.", "Happy to help.", "Of course.", "My pleasure."],
  },
} as const;

export type VoiceCueGroup = keyof typeof VOICE_CUE_GROUPS;
type Alternative = 2 | 3 | 4 | 5;
type OriginalCue = VoiceCueGroup | `${VoiceCueGroup}-${Alternative}`;

// A saved turn holds its recording ID. Keep the old wording for transcript playback history.
const RETIRED_VOICE_CUES = {
  "neutral": "Ya.",
  "neutral-2": "Mm-hmm.",
  "neutral-5": "Uh-huh.",
  "question-3": "Hmm, one second.",
  "correction-2": "Ah, I see.",
  "correction-5": "Ah, thanks.",
  "disappointment-3": "Ah, that’s a shame.",
  "disappointment-5": "Oh, that’s rough.",
  "celebration-3": "Oh, nice!",
} as const;
type RetiredCue = keyof typeof RETIRED_VOICE_CUES;
export type VoiceCue = Exclude<OriginalCue, RetiredCue> | `${RetiredCue}-v2`;
export type SavedVoiceCue = VoiceCue | RetiredCue;
const isRetiredCue = (id: unknown): id is RetiredCue => typeof id === "string" && Object.hasOwn(RETIRED_VOICE_CUES, id);

export function voiceCueId(group: VoiceCueGroup, index: number): VoiceCue {
  const id: OriginalCue = index === 0 ? group : `${group}-${(index + 1) as Alternative}`;
  return isRetiredCue(id) ? `${id}-v2` : id;
}

export const VOICE_CUES = Object.fromEntries(
  (Object.keys(VOICE_CUE_GROUPS) as VoiceCueGroup[]).flatMap(group =>
    VOICE_CUE_GROUPS[group].lines.map((text, index) => [voiceCueId(group, index), { text }]))
) as Record<VoiceCue, { text: string }>;

export const isVoiceCueGroup = (id: unknown): id is VoiceCueGroup => typeof id === "string" && Object.hasOwn(VOICE_CUE_GROUPS, id);
export const isVoiceCue = (id: unknown): id is VoiceCue => typeof id === "string" && Object.hasOwn(VOICE_CUES, id);

export function savedVoiceCueText(id: unknown): string | undefined {
  if (isRetiredCue(id)) return RETIRED_VOICE_CUES[id];
  if (isVoiceCue(id)) return VOICE_CUES[id].text;
}
