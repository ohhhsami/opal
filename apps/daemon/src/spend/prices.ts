// List prices, in US dollars per million tokens. Read from the providers' pricing pages on 2026-11-25:
// https://platform.claude.com/docs/en/about-claude/pricing and https://developers.openai.com/api/docs/pricing
// Standard tier, short context. A model that is not here has no price: its tokens are counted and its cost is not guessed.

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number };
type Price = { in: number; out: number; read: number; write: number };

const claude = (input: number, write: number, read: number, out: number): Price => ({ in: input, out, read, write });
/** OpenAI has no separate price for writing to its cache. */
const openai = (input: number, cached: number, out: number): Price => ({ in: input, out, read: cached, write: input });

/** First match wins, so a newer version sits above the family it belongs to. */
const TABLE: [RegExp, Price][] = [
  [/(fable|mythos)-5-2/, claude(8, 10, 0.2, 40)],
  [/(fable|mythos)-5-1/, claude(10, 12.5, 0.25, 50)],
  [/(fable|mythos)-5/, claude(10, 12.5, 1, 50)],
  [/opus-5-5/, claude(4, 5, 0.2, 20)],
  [/opus-(5|4-[5-8])/, claude(5, 6.25, 0.5, 25)],
  [/sonnet-5-5/, claude(2, 2.5, 0.1, 10)],
  [/sonnet-5/, claude(2, 2.5, 0.2, 10)],
  [/sonnet-4/, claude(3, 3.75, 0.3, 15)],
  // Prompts over 100,000 tokens cost five times this. Egg's own are far smaller.
  [/haiku-5-5/, claude(0.1, 0.125, 0.01, 0.5)],
  [/haiku-4-5/, claude(1, 1.25, 0.1, 5)],
  [/gpt-6-luna/, openai(0.1, 0.01, 0.5)],
  [/gpt-6\.1-terra/, openai(1, 0.05, 5)],
  [/gpt-6-sol/, openai(2, 0.2, 10)],
  [/gpt-6\.[12]-sol/, openai(2, 0.1, 10)],
  [/gpt-6-astra/, openai(10, 1, 50)],
  [/gpt-6\.2-astra/, openai(8, 0.4, 40)],
  [/gpt-5\.6-luna/, openai(0.2, 0.02, 1.2)],
  [/gpt-5\.6-terra/, openai(2, 0.2, 12)],
  [/gpt-5\.6-sol/, openai(4, 0.4, 20)],
];

/** What these tokens cost at the list price, or null when the model's price is not known. */
export function priceOf(model: string | null | undefined, t: Tokens): number | null {
  const price = model ? TABLE.find(([name]) => name.test(model.toLowerCase()))?.[1] : undefined;
  if (!price) return null;
  return (t.input * price.in + t.output * price.out + t.cacheRead * price.read + t.cacheWrite * price.write) / 1e6;
}

/** GPT-Live is billed by the second, not the token: five cents a minute while it converses, two while it stands by. */
export const voicePrice = (seconds: number, standby: boolean): number => (seconds / 60) * (standby ? 0.02 : 0.05);
