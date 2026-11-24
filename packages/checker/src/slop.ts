// Anti-slop rules. Checked deterministically, and they block. Generated UI over-explains by default.
const FILLER = [
  "welcome to", "here you can", "easily manage", "get started by", "this page shows", "this page lets", "this section", "use this to",
  "in this view", "below you", "click here", "simply ", "keep track of all", "all in one place", "at a glance", "manage your",
  "you can ", "allows you to", "lets you ", "stay on top of", "overview of your", "this is where",
];

export const words = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

export function fillerIn(s: string): string | null {
  const lower = s.toLowerCase();
  return FILLER.find((p) => lower.includes(p)) ?? null;
}

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;
const HTML = /<\/?[a-z][^>]*>/i;
const STYLE = /(\bstyle\s*=|\bclass(Name)?\s*=|#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|[a-z-]+\s*:\s*[^;]+;)/i;

/** Why a piece of text falls outside the vocabulary, or null. */
export function outsideVocabulary(s: string): string | null {
  if (EMOJI.test(s)) return "emoji";
  if (HTML.test(s)) return "HTML";
  if (STYLE.test(s)) return "styling";
  return null;
}
