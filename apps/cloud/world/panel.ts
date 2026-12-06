// The panel at the top left. In the world everyone shares: where this is and how many are here, who you are (your
// creature opens the choice of one), the tabs Talk, Share, Follow, Live and Search, and the way to worlds people build. A
// visitor not signed in (a guest) sees one Sign in, and only what they can use: Talk with the glad reactions, Follow,
// Live and Search. A world someone builds has a panel of its own
// (own/panel.ts). Each tab's own part fills its slot.
import { tellEgg } from "./api.ts";
import type { Ctx, Tab } from "./ctx.ts";
import { createOwnPanel } from "./own/panel.ts";
import { gamesRow } from "./games.ts";
import { hooks } from "./own/worlds.ts";
import { createHead, createTabs, el, icon, type TabDef } from "./parts.ts";
import { initTips } from "./tips.ts";

export { el, icon } from "./parts.ts";

const TABS: TabDef[] = [
  { id: "chat", label: "Talk" },
  { id: "share", label: "Share" },
  { id: "follow", label: "Follow" },
  { id: "live", label: "Live" },
  { id: "search", label: "Search" },
];
const GUEST: Tab[] = ["chat", "follow", "live", "search"];

export function init(ctx: Ctx): void {
  initTips();
  const signIn = (): void => {
    if (ctx.inEgg) tellEgg({ type: "egg:sign-in" });
    else location.href = `/account?next=${encodeURIComponent(location.pathname)}`;
  };
  if (ctx.own) {
    const own = createOwnPanel(ctx, signIn);
    ctx.use.panel = { show: own.tabs.show, tab: own.tabs.tab, slot: own.tabs.slot, signIn };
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

  const worlds = el("button", "row panel-worlds", { type: "button" }, icon("cube", 18), el("span", "row-title", {}, "Worlds"), icon("back", 14));
  worlds.addEventListener("click", () => hooks.open());

  const account = (who: { name: string } | null): void => {
    head.account(who);
    tabs.allow(who ? TABS.map((t) => t.id) : GUEST, "chat");
  };
  ctx.on("meta", (meta) => {
    count.textContent = `${meta.people} here`;
    count.hidden = !(meta.people > 0);
    account(meta.me);
  });
  ctx.on("tell", (told) => { if (told.type === "ready") account(told.guest ? null : told.me); });

  box.append(head.root, tabs.bar, ...tabs.views, el("footer", "panel-foot", {}, worlds, gamesRow(ctx)));
  ctx.ui.append(box);
  ctx.use.panel = { show: tabs.show, tab: tabs.tab, slot: tabs.slot, signIn };
}
