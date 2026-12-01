// The name of an icon, shown when you rest on it. One layer serves every button that has no words of its own: it
// reads the button's `aria-label`, and its key from `data-keys`, so a new icon button gets its name with nothing
// more to write. A name, never a sentence. The same behaviour as Egg's own (apps/web/src/views/Tips.tsx).
const WAIT_MS = 380;
/** Having just read one name, the next appears at once. */
const WARM_MS = 700;
const GAP = 9;

const label = (el: HTMLElement): string => (el.dataset.tip ?? el.getAttribute("aria-label") ?? "").trim();

/** The thing under the pointer that has a name but does not show it. */
function named(from: EventTarget | null): HTMLElement | null {
  if (!(from instanceof Element)) return null;
  const el = from.closest<HTMLElement>("[data-tip], button[aria-label], [role='tab'][aria-label], [role='button'][aria-label], a[aria-label]");
  if (!el || el.hasAttribute("disabled")) return null;
  const text = label(el);
  // A button that already says its name needs no second copy of it.
  if (!text || (!el.dataset.tip && (el.textContent ?? "").trim().toLowerCase().includes(text.toLowerCase()))) return null;
  return el;
}

export function initTips(): void {
  const box = document.createElement("div");
  box.className = "tip";
  box.setAttribute("role", "tooltip");
  const words = document.createElement("span");
  const keys = document.createElement("kbd");
  box.append(words, keys);
  document.body.append(box);

  let timer = 0;
  let over: HTMLElement | null = null;
  let lastShown = -Infinity;
  // After a press, the thing pressed stays quiet until the pointer has been somewhere else.
  let pressed: string | null = null;

  const place = (el: HTMLElement): void => {
    const r = el.getBoundingClientRect();
    words.textContent = label(el);
    keys.textContent = el.dataset.keys ?? "";
    keys.hidden = !el.dataset.keys;
    // Centred on the icon and kept inside the window: under it, or over it when there is no room below.
    const width = box.offsetWidth;
    const left = Math.max(8, Math.min(innerWidth - width - 8, r.left + r.width / 2 - width / 2));
    const below = r.bottom + GAP + 30 < innerHeight && el.dataset.tipSide !== "top" && !el.closest("[data-tip-side='top']");
    box.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(below ? r.bottom + GAP : r.top - GAP - 26)}px, 0)`;
  };
  const hide = (): void => {
    clearTimeout(timer);
    if (over) lastShown = performance.now();
    over = null;
    delete box.dataset.on;
  };
  const show = (el: HTMLElement, wait: number): void => {
    if (el === over) return;
    clearTimeout(timer);
    over = el;
    timer = window.setTimeout(() => {
      if (over !== el || !el.isConnected) return;
      place(el);
      box.dataset.on = "";
      lastShown = performance.now();
    }, wait);
  };

  addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const el = named(e.target);
    if (!el) { pressed = null; if (over) hide(); return; }
    if (label(el) === pressed) return;
    pressed = null;
    show(el, performance.now() - lastShown < WARM_MS ? 0 : WAIT_MS);
  }, true);
  addEventListener("pointerdown", (e) => { const el = named(e.target); pressed = el ? label(el) : null; hide(); }, true);
  addEventListener("keydown", hide, true);
  addEventListener("wheel", hide, { capture: true, passive: true });
  addEventListener("focusin", (e) => { const el = named(e.target); if (el?.matches(":focus-visible")) show(el, 0); }, true);
  addEventListener("focusout", hide, true);
  addEventListener("blur", hide);
}
