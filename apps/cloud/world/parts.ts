// What the page's panels are built with: an element, an icon, the head of a panel (where this is, who is here and
// who you are) and a strip of tabs with a view for each. The shared world's panel and a built world's panel are
// both made of these, so they look and behave alike.
import { createMe } from "./me.ts";
import type { Ctx, Tab } from "./ctx.ts";
import { iconSvg } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";

/** An element with its class, attributes and children. Text children go in as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** One of the page's icons, in the colour of the text round it. */
export function icon(name: IconName, size = 18): HTMLSpanElement {
  const span = el("span", "icon");
  // The page's own drawing, by name: nothing anyone typed.
  span.innerHTML = iconSvg(name, size);
  return span;
}

/** A button that is one icon. Its name is its `aria-label`, which the tip layer shows; `keys` is its key, shown beside. */
export function iconButton(name: IconName, label: string, opts: { className?: string; keys?: string; size?: number; press?: (e: MouseEvent) => void } = {}): HTMLButtonElement {
  const button = el("button", `${opts.className ?? "btn-quiet"} btn-icon`, { type: "button", "aria-label": label }, icon(name, opts.size ?? 16));
  if (opts.keys) { button.dataset.keys = opts.keys; button.setAttribute("aria-keyshortcuts", opts.keys); }
  if (opts.press) button.addEventListener("click", opts.press);
  return button;
}

export const small = (): boolean => matchMedia("(max-width: 720px)").matches;

/**
 * The head of a panel: the place's name in the serif face, a line of facts under it, and at the end who you are
 * (your creature and name, which opens the choice of creature). A guest has their own name there and the one Sign in.
 */
export function createHead(ctx: Ctx, signIn: () => void) {
  const title = el("strong", "panel-title");
  const facts = el("span", "panel-facts");
  const me = createMe(ctx);
  me.chip.hidden = true;
  const enter = el("button", "btn-primary", { type: "button" }, "Sign in");
  enter.hidden = true;
  enter.addEventListener("click", signIn);
  const root = el("header", "panel-head", {}, el("div", "panel-place", {}, title, facts), me.chip, enter);
  // A guest's name comes with the line to the world, and again whenever they change it.
  let guest = "";
  let now: { name: string } | null | undefined;
  const account = (who: { name: string } | null | undefined): void => {
    now = who;
    me.chip.hidden = !who && !guest;
    enter.hidden = who !== null;
    if (who) me.name(who.name, true);
    else if (guest) me.name(guest, false);
  };
  ctx.on("tell", (told) => { if (told.type === "ready") guest = told.guest ? told.name : ""; });
  ctx.on("named", ({ name }) => { if (guest) { guest = name; account(now); } });
  return {
    root, title, facts,
    /** Who the person is, or null for a visitor not signed in. Undefined: not known yet, and neither is shown. */
    account,
  };
}

/** A tab. With `icon` it is that icon alone, and its label is its name: the tip layer shows it. */
export type TabDef = { id: Tab; label: string; icon?: IconName };

/**
 * Tabs on one track, and a view for each. On a small window the views fold away, so the scene stays in sight:
 * pressing the chosen tab folds and unfolds it. With `fold` "always" that press does so on any window (the dock).
 */
export function createTabs(ctx: Ctx, defs: readonly TabDef[], box: HTMLElement, opts: { fold?: "small" | "always" } = {}) {
  const always = opts.fold === "always";
  let shown: Tab = defs[0]!.id;
  const buttons = new Map<Tab, HTMLButtonElement>();
  const slots = new Map<Tab, HTMLElement>();
  const bar = el("div", "seg panel-tabs", { role: "tablist", "data-fill": "" });
  const views: HTMLElement[] = [];
  if (small()) box.dataset.folded = "";

  const show = (tab: Tab, unfold = true): void => {
    if (!buttons.has(tab) || buttons.get(tab)!.hidden) return;
    if (unfold) delete box.dataset.folded;
    for (const [id, button] of buttons) button.setAttribute("aria-selected", String(id === tab));
    for (const [id, slot] of slots) slot.hidden = id !== tab;
    if (tab === shown) return;
    shown = tab;
    ctx.emit("tab", { tab });
  };
  for (const tab of defs) {
    const button = el("button", "seg-one", { type: "button", role: "tab", id: `tab-${tab.id}`, "aria-controls": `view-${tab.id}` }, tab.icon ? icon(tab.icon, 18) : tab.label);
    if (tab.icon) button.setAttribute("aria-label", tab.label);
    button.addEventListener("click", () => {
      if (tab.id === shown && (always || small())) { box.toggleAttribute("data-folded"); return; }
      show(tab.id);
    });
    const slot = el("section", "panel-view stack", { role: "tabpanel", id: `view-${tab.id}`, "aria-labelledby": `tab-${tab.id}` });
    buttons.set(tab.id, button);
    slots.set(tab.id, slot);
    bar.append(button);
    views.push(slot);
  }
  show(shown, false);

  return {
    bar, views, show,
    tab: (): Tab => shown,
    /** The element a tab's own part fills. A tab this panel does not have gets one that is never shown. */
    slot: (tab: Tab): HTMLElement => slots.get(tab) ?? el("section"),
    has: (tab: Tab): boolean => buttons.has(tab),
    /** A dot on a tab: something in it has not been looked at. */
    mark(tab: Tab, on: boolean): void { buttons.get(tab)?.toggleAttribute("data-mark", on); },
    /** Which tabs there are for this person. If the one showing goes, `first` shows, or the first that is left. */
    allow(ids: readonly Tab[], first?: Tab): void {
      for (const [id, button] of buttons) button.hidden = !ids.includes(id);
      bar.hidden = ids.length < 2;
      if (ids.includes(shown)) return;
      show(first && ids.includes(first) ? first : ids[0]!, false);
      // A tab that takes the keys when it is chosen (Search) does not take them when it only fell to it.
      if (document.activeElement instanceof HTMLElement && box.contains(document.activeElement)) document.activeElement.blur();
    },
  };
}
