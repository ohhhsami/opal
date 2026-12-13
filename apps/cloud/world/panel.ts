// The panel at the top left. In the world everyone shares: where this is and how many are here, who you are (your
// creature opens the choice of one), and the tabs Nearby, Live, Search, Worlds (own/worlds.ts) and Games (games.ts).
// A visitor not signed in (a guest) sees one Sign in beside their name. A world someone builds has a panel of its own
// (own/panel.ts). Talking, chatting and sharing are in the dock at the bottom (dock.ts), which comes up here too:
// each tab's own part asks for its slot and is given the panel's or the dock's.
import { tellEgg } from "./api.ts";
import { goesAway } from "./away.ts";
import type { Ctx, Services, Tab } from "./ctx.ts";
import { createDock } from "./dock.ts";
import { createOwnPanel } from "./own/panel.ts";
import { createHead, createTabs, el, type TabDef } from "./parts.ts";
import { initTips } from "./tips.ts";

export { el, icon } from "./parts.ts";

const TABS: TabDef[] = [
  { id: "near", label: "Nearby" },
  { id: "live", label: "Live" },
  { id: "search", label: "Search" },
  { id: "worlds", label: "Worlds" },
  { id: "games", label: "Games" },
];

export function init(ctx: Ctx): void {
  initTips();
  const signIn = (): void => {
    if (ctx.inEgg) tellEgg({ type: "egg:sign-in" });
    else location.href = `/account?next=${encodeURIComponent(location.pathname)}`;
  };
  const dock = createDock(ctx).tabs;
  type Tabs = Pick<typeof dock, "show" | "tab" | "slot" | "mark">;
  const both = (tabs: Tabs): Services["panel"] => ({
    show: (tab: Tab) => (dock.has(tab) ? dock : tabs).show(tab),
    tab: tabs.tab,
    slot: (tab: Tab) => (dock.has(tab) ? dock : tabs).slot(tab),
    mark: (tab: Tab, on: boolean) => (dock.has(tab) ? dock : tabs).mark(tab, on),
    signIn,
  });
  if (ctx.own) {
    ctx.use.panel = both(createOwnPanel(ctx, signIn, dock.slot("share")).tabs);
    return;
  }

  const box = el("aside", "panel glass", { "aria-label": "Everyone" });
  const head = createHead(ctx, signIn);
  head.title.textContent = "Everyone";
  const tabs = createTabs(ctx, TABS, box);

  // How many are here, with a mark that is lit while anyone is.
  const count = el("span", "panel-count");
  head.facts.append(count);
  count.hidden = true;

  ctx.on("meta", (meta) => {
    head.account(meta.me);
  });
  ctx.on("net", ({ connected }) => { if (!connected) count.hidden = true; });
  ctx.on("tell", (told) => {
    if (told.type === "ready") head.account(told.guest ? null : told.me);
    if (told.type === "room:count") {
      count.textContent = `${told.people} here`;
      count.hidden = told.people === 0;
    }
  });

  box.append(head.root, tabs.bar, ...tabs.views);
  ctx.ui.append(box);
  goesAway(box);
  ctx.use.panel = both(tabs);
}
