// The dock at the bottom centre (plan/35-world.md): a box, and a rail of icons standing outside it at its left,
// as tall as the box. The rail has Talk and Share; pressing the chosen one folds the box away.
// Talk holds two things, chosen by tiles at the box's left as Share's kinds are: Talk (words and reactions to
// everyone near) and Chat thread (with one who is near, plan/51-personality.md). A visitor not signed in has Talk.
// Each part fills its slot, as in the panel: to them Talk and Chat thread are two tabs still.
import { goesAway, placeOf } from "./away.ts";
import type { Ctx, Tab } from "./ctx.ts";
import type { IconName } from "./icon-paths.ts";
import { createTabs, el, icon, type TabDef } from "./parts.ts";

const TABS: TabDef[] = [
  { id: "talk", label: "Talk", icon: "chat" },
  { id: "share", label: "Share", icon: "share" },
];
type Way = "talk" | "chat";
const WAYS: { id: Way; label: string; icon: IconName }[] = [
  { id: "talk", label: "Talk", icon: "chat" },
  { id: "chat", label: "Chat thread", icon: "thread" },
];
const isWay = (tab: Tab): tab is Way => tab === "talk" || tab === "chat";

export function createDock(ctx: Ctx) {
  const box = el("aside", "dock", { "aria-label": "Talk" });
  const tabs = createTabs(ctx, TABS, box, { fold: "always" });
  tabs.bar.setAttribute("aria-orientation", "vertical");
  delete tabs.bar.dataset.fill;
  const rail = el("div", "dock-rail glass", {}, el("div", "dock-rail-in", {}, tabs.bar));
  box.append(rail, el("div", "dock-box glass", {}, ...tabs.views));
  ctx.ui.append(box);
  goesAway(box);

  // Talk's two ways: a tile and a place for each.
  let way: Way = "talk";
  const places = new Map<Way, HTMLElement>();
  const tiles = new Map<Way, HTMLButtonElement>();
  const pick = (next: Way): void => {
    for (const [id, tile] of tiles) tile.setAttribute("aria-pressed", String(id === next));
    for (const [id, place] of places) place.hidden = id !== next;
    if (next === way) return;
    way = next;
    ctx.emit("tab", { tab: next });
  };
  for (const one of WAYS) {
    const tile = el("button", "tile", { type: "button" }, icon(one.icon, 16), el("span", "", {}, one.label));
    tile.addEventListener("click", () => pick(one.id));
    tiles.set(one.id, tile);
    places.set(one.id, el("div", "dock-way"));
  }
  tabs.slot("talk").append(el("div", "tiles-body", {}, el("div", "tiles", { role: "group", "aria-label": "Talk", "data-cols": "1" }, ...tiles.values()), el("div", "tiles-rest", {}, ...places.values())));
  pick(way);

  const account = (who: { name: string } | null): void => {
    tabs.allow(who ? TABS.map((t) => t.id) : ["talk"], "talk");
    // With Talk alone its icon stays: it folds the box.
    tabs.bar.hidden = false;
  };
  ctx.on("meta", (meta) => account(meta.me));
  ctx.on("tell", (told) => { if (told.type === "ready") account(told.guest ? null : told.me); });

  // What else sits at the bottom (the one line, a guest's name, a world's card) keeps clear by this: how far the
  // dock's top is from the window's bottom. Nothing while it is not there.
  // By its place, not where it is drawn: moved off the screen (away.ts) it still holds its room.
  const measure = (): void => {
    const at = placeOf(box);
    document.documentElement.style.setProperty("--dock-top", `${at ? Math.round(innerHeight - at.top) : 0}px`);
  };
  new ResizeObserver(measure).observe(box);
  ctx.on("resize", measure);
  measure();

  return {
    box,
    tabs: {
      tab: tabs.tab,
      has: (tab: Tab): boolean => isWay(tab) || tabs.has(tab),
      slot: (tab: Tab): HTMLElement => (isWay(tab) ? places.get(tab)! : tabs.slot(tab)),
      show(tab: Tab): void {
        if (isWay(tab)) pick(tab);
        tabs.show(isWay(tab) ? "talk" : tab);
      },
      /** A dot: on a tab of the rail, or for a chat thread on its tile and on Talk in the rail. */
      mark(tab: Tab, on: boolean): void {
        if (tab === "chat") tiles.get("chat")!.toggleAttribute("data-mark", on);
        tabs.mark(isWay(tab) ? "talk" : tab, on);
      },
    },
  };
}
