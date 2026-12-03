/**
 * A wheel anywhere over a panel scrolls what the panel holds: over its head and its margins too, not only over
 * the part that scrolls. Something under the pointer that still scrolls that way takes the wheel first, and a
 * wheel another handler has already used (a deck turning, the canvas panning) is left alone.
 */
export function wheelToReader(panel: HTMLElement): () => void {
  const wheel = (e: WheelEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? panel.clientHeight : 1);
    if (!dy) return;
    for (let el = e.target as Element | null; el && el !== panel.parentElement; el = el.parentElement) if (scrolls(el, dy)) return;
    reader(panel)?.scrollBy({ top: dy, behavior: "instant" });
  };
  panel.addEventListener("wheel", wheel, { passive: true });
  return () => panel.removeEventListener("wheel", wheel);
}

const scrollable = (el: Element) => /auto|scroll/.test(getComputedStyle(el).overflowY);

/** Whether the browser itself scrolls this element for a wheel going that way. */
function scrolls(el: Element, dy: number): boolean {
  const room = dy > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 0;
  return room && scrollable(el);
}

/** The largest part of the panel that scrolls. A deck snaps page by page and turns only by its own wheel. */
function reader(panel: HTMLElement): Element | null {
  let best: Element | null = null;
  let area = 0;
  for (const el of panel.querySelectorAll("*")) {
    if (el.scrollHeight - el.clientHeight <= 1 || el.clientWidth * el.clientHeight <= area) continue;
    if (!scrollable(el) || getComputedStyle(el).scrollSnapType !== "none") continue;
    best = el;
    area = el.clientWidth * el.clientHeight;
  }
  return best;
}
