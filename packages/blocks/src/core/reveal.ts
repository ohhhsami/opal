// A place asked for from outside its page: search opens a page at one block. Whatever hides the block opens the way
// to it (a tab, a fold of the page, an accordion, a toggle), then the block is brought into view and lit for a
// moment, with the words that were looked for marked. Nothing is kept: the place is forgotten a few seconds on.
import { useEffect, useSyncExternalStore } from "react";
import { pathTo } from "../defs/places.ts";
import { useSurface } from "./runtime.ts";

export type Reveal = { page?: string; record?: string; block?: string; /** A page of a website shown in the block. */ file?: string; /** Words to mark, the likeliest first. */ find?: string[] };
type Asked = Reveal & { n: number };

let asked: Asked | null = null;
let count = 0;
let forget: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const tell = () => { for (const l of listeners) l(); };

export function reveal(r: Reveal): void {
  asked = { ...r, n: ++count };
  clearTimeout(forget);
  forget = setTimeout(() => { asked = null; tell(); }, 6000);
  tell();
}

const useAsked = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => asked, () => null);

/** The place asked for, when it is on the surface this block is drawn in: the chain of components down to it. */
export function useRevealed(): (Asked & { path: string[] }) | null {
  const s = useSurface();
  const a = useAsked();
  if (!a) return null;
  const here = a.page ? s.address === `page:${a.page}` : !!a.record && s.record?.id === a.record && s.address.endsWith("/design");
  if (!here) return null;
  return { ...a, path: a.block ? pathTo(s.components.values(), a.block) : [] };
}

/** Marks the first of `texts` found in `root`, and returns its position in the text. */
function markText(root: Element, texts: string[]): Range | null {
  for (const q of texts) {
    const needle = q.toLowerCase();
    if (needle.length < 2) continue;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const i = (t.nodeValue ?? "").toLowerCase().indexOf(needle);
      const el = t.parentElement;
      if (i < 0 || !el || !el.getClientRects().length) continue;
      const range = document.createRange();
      range.setStart(t, i);
      range.setEnd(t, i + needle.length);
      try { CSS.highlights.set("egg-find", new Highlight(range)); setTimeout(() => CSS.highlights.delete("egg-find"), 6000); } catch { /* an older browser lights the block only */ }
      return range;
    }
  }
  return null;
}

/** Called once per surface: when the place asked for is drawn, it is scrolled to and lit. */
export function useShowRevealed(): void {
  const s = useSurface();
  const r = useRevealed();
  const n = r?.n;
  useEffect(() => {
    if (!r?.block) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const el = document.querySelector<HTMLElement>(`[data-egg-ref="${CSS.escape(`${s.address}/block:${r.block}`)}"]`);
      // The way to it opens first (a tab, a fold), so the block may not be drawn yet.
      if (!el || !el.getClientRects().length) { if (++tries < 25) timer = setTimeout(look, 120); return; }
      const word = r.find?.length ? markText(el, r.find) : null;
      const local = new CustomEvent("egg:show-in-reader", { bubbles: true, cancelable: true, detail: word ?? el });
      if (el.dispatchEvent(local)) (word?.startContainer.parentElement ?? el).scrollIntoView({ block: "center", behavior: "smooth" });
      el.setAttribute("data-egg-found", "");
      timer = setTimeout(() => el.removeAttribute("data-egg-found"), 2600);
    };
    timer = setTimeout(look, 60);
    return () => clearTimeout(timer);
  }, [n]);
}
