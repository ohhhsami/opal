/** A Curio always leads to its original. A price belongs to its source and currency. */
export type Curio = {
  kind: "art" | "story" | "product";
  title: string;
  url: string;
  image: string;
  width?: number;
  height?: number;
  publisher: string;
  price?: number;
  currency?: string;
  at?: string;
};
export const curioCovers = [
  { topic: "Japanese prints", artist: "Katsushika Hokusai", title: "Under the Wave off Kanagawa", id: 45434 },
  { topic: "Still life", artist: "Paul Cézanne", title: "Still Life with Apples and a Pot of Primroses", id: 435882 },
  { topic: "Landscapes", artist: "Vincent van Gogh", title: "Wheat Field with Cypresses", id: 436535 },
] as const;
export function publicLink(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  try {
    const u = new URL(value);
    if (
      u.protocol === "https:" &&
      u.hostname.includes(".") &&
      !u.username &&
      !u.password &&
      !u.hostname.endsWith(".local") &&
      !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)
    )
      return u.href;
  } catch {}
}

export type CurioFeedback = { rating: "like" | "dislike" | "note"; remark: string; revision: string };
