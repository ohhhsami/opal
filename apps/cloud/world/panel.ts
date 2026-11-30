// The glass panel at the top left: who is here, who you are, and the four tabs. Each tab's own part fills its slot.
// Also the two small helpers every part of the panel builds its elements with.
import { tellEgg } from "./api.ts";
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

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "chat", label: "Talk", icon: "chat" },
  { id: "share", label: "Share", icon: "share" },
  { id: "live", label: "Live", icon: "live" },
  { id: "search", label: "Search", icon: "search" },
];

export function init(ctx: Ctx): void {
  const signIn = (): void => {
    if (ctx.inEgg) tellEgg({ type: "egg:sign-in" });
    else location.href = "/account?next=/world";
  };

  // The bar: the world's name, how many are here, room for one more entry, and who you are.
  const count = el("span", "panel-count");
  const people = el("span", "panel-people", {}, icon("together", 15), count);
  people.hidden = true;
  const name = el("span", "panel-name");
  const me = el("span", "panel-me", {}, icon("person", 15), name);
  me.hidden = true;
  const enter = el("button", "btn panel-sign-in", { type: "button" }, "Sign in");
  enter.addEventListener("click", signIn);
  const bar = el("div", "panel-bar", {}, el("div", "panel-who", {}, el("strong", "panel-title", {}, "Everyone"), people), el("div", "panel-extra"), me, enter);

  const account = (who: { name: string } | null): void => {
    name.textContent = who?.name ?? "";
    me.hidden = !who;
    enter.hidden = !!who;
  };
  ctx.on("meta", (meta) => {
    count.textContent = String(meta.people);
    people.hidden = !(meta.people > 0);
    people.setAttribute("aria-label", `${meta.people} here`);
    account(meta.me);
  });
  ctx.on("tell", (told) => { if (told.type === "ready") account(told.me); });

  // The tabs, and a slot for each.
  let shown: Tab = "chat";
  const buttons = new Map<Tab, HTMLButtonElement>();
  const slots = new Map<Tab, HTMLElement>();
  const tabs = el("div", "panel-tabs", { role: "tablist" });
  const views: HTMLElement[] = [];
  const show = (tab: Tab): void => {
    for (const [id, button] of buttons) button.setAttribute("aria-selected", String(id === tab));
    for (const [id, slot] of slots) slot.hidden = id !== tab;
    if (tab === shown) return;
    shown = tab;
    ctx.emit("tab", { tab });
  };
  for (const tab of TABS) {
    const button = el("button", "panel-tab", { type: "button", role: "tab", id: `tab-${tab.id}`, "aria-controls": `view-${tab.id}` }, icon(tab.icon, 14), el("span", "", {}, tab.label));
    button.addEventListener("click", () => show(tab.id));
    const slot = el("section", "panel-view stack", { role: "tabpanel", id: `view-${tab.id}`, "aria-labelledby": `tab-${tab.id}` });
    buttons.set(tab.id, button);
    slots.set(tab.id, slot);
    tabs.append(button);
    views.push(slot);
  }
  show(shown);

  ctx.ui.append(el("aside", "panel", { "aria-label": "Everyone" }, bar, tabs, ...views));
  ctx.use.panel = { show, tab: () => shown, slot: (tab) => slots.get(tab)!, signIn };
}
