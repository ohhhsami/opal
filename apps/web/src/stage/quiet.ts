// Over a website or a file that fills the screen, what is above the line (what was said, the work in flight) fades
// out. It comes back for a while when there is news, and while the line is rested on (the owner, 2026-12-04).
import { useEffect, useRef, useState } from "react";
import { useStore } from "../state.ts";

const NEWS_MS = 4500;

/**
 * True for a while after there is news: something said, a piece of work starting, changing how it stands or ending,
 * something asked of the owner, a hatchling starting or stopping. What a busy piece of work is doing now changes all
 * the time and is not news.
 */
export function useNews(): boolean {
  const said = useStore((s) => s.bubbles.at(-1)?.id ?? "");
  const work = useStore((s) => Object.values(s.work).flat().map((w) => `${w.run}:${w.status}:${w.ended ? 1 : 0}`).join());
  const asked = useStore((s) => s.requests.map((r) => `${r.id}:${r.status}`).join());
  const busy = useStore((s) => Object.entries(s.activity).filter(([, l]) => l).map(([h]) => h).join());
  const key = `${said}|${work}|${asked}|${busy}`;
  const [news, setNews] = useState(false);
  const last = useRef(key);
  useEffect(() => {
    if (key === last.current) return;
    last.current = key;
    setNews(true);
    const t = setTimeout(() => setNews(false), NEWS_MS);
    return () => clearTimeout(t);
  }, [key]);
  return news;
}
