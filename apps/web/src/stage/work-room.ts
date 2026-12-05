// Room for a piece of work opened in the column at the top right (plan/26-several-at-once.md). Its card goes
// above its chip and the chip stays where it was pressed: what is above slides up by the card's height, and what
// slides past the top of the column hides. When there is not that much above, the chip and what is under it move
// down by the rest (the owner, 2026-12-04).
import { type RefObject, useLayoutEffect } from "react";

const GAP = 6;
const ITEMS = ".waiting-toast, .waiting-more, .work-chip";

/** Where an element sits in the column, without the slide, counting the row's own scrolling. */
function inColumn(el: HTMLElement, col: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = el; n && n !== col; ) {
    const up = n.offsetParent as HTMLElement | null;
    y += n.offsetTop - (up && up !== col ? up.scrollTop : 0);
    n = up;
  }
  return y;
}

/** Where each item was on screen just before a card opens or closes, so each can move from there. */
let before: Map<Element, number> | null = null;
export function remember(): void {
  const col = document.querySelector(".side-column");
  before = col ? new Map([...col.querySelectorAll(ITEMS)].map((el) => [el, el.getBoundingClientRect().top])) : null;
}
function glide(): void {
  const was = before;
  before = null;
  if (!was || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const [el, top] of was) {
    if (!el.isConnected) continue;
    const d = top - el.getBoundingClientRect().top;
    if (Math.abs(d) > 0.5) el.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }
}

export function useMakeRoom(row: RefObject<HTMLDivElement | null>, open: string | null): void {
  useLayoutEffect(() => {
    const list = row.current;
    const col = list?.closest<HTMLElement>(".side-column");
    if (!list || !col) return;
    const clear = () => { col.style.removeProperty("--shift"); for (const el of col.querySelectorAll("[data-pushed]")) el.removeAttribute("data-pushed"); };
    const card = list.querySelector<HTMLElement>(".work-panel");
    const frame = card?.closest("dialog");
    if (!open || !card || !frame) { clear(); return; }
    const chip = frame.nextElementSibling as HTMLElement | null;
    let modal = false;
    const place = () => {
      if (modal) return;
      if (card.offsetHeight > window.innerHeight) {
        clear();
        const focused = document.activeElement;
        frame.close();
        frame.removeAttribute("role");
        frame.setAttribute("aria-label", card.ariaLabel ?? "Work");
        frame.showModal();
        modal = true;
        if (focused instanceof HTMLElement && frame.contains(focused)) focused.focus({ preventScroll: true });
        return;
      }
      // Inside the row, which scrolls when it is long: the card and its chip in view.
      if (card.offsetTop < list.scrollTop) list.scrollTop = card.offsetTop;
      else if (chip && chip.offsetTop + chip.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.min(card.offsetTop, chip.offsetTop + chip.offsetHeight - list.clientHeight);
      const shift = Math.max(0, Math.min(card.offsetHeight + GAP, inColumn(card, col)));
      if (col.style.getPropertyValue("--shift") !== `${shift}px`) col.style.setProperty("--shift", `${shift}px`);
      for (const el of col.querySelectorAll<HTMLElement>(ITEMS)) el.toggleAttribute("data-pushed", inColumn(el, col) - shift < -1);
    };
    place();
    let pending = 0;
    const seen = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(place);
    });
    for (const el of [card, list, col]) seen.observe(el);
    addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(pending);
      seen.disconnect();
      removeEventListener("resize", place);
      clear();
      if (modal) {
        frame.close();
        chip?.focus({ preventScroll: true });
      }
    };
  }, [row, open]);
  // After the room is made: each item moves from where it was, the pressed chip not at all.
  useLayoutEffect(glide, [open]);
}
