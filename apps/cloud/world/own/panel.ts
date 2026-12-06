// The panel of a world someone builds (plan/36-own-worlds.md). It is the world's own, not the shared world's: the
// world's name, its owner and how many are inside; Build or Play for whoever may build; the buttons that apply now
// (step into a body, ready, leave it, reset); then in Play the tabs Talk, World, Share, Follow and Live, and in Build the
// builder and nothing else. Play and Build fill the places made here.
import type { Ctx, Services, Tab } from "../ctx.ts";
import { createHead, createTabs, el, icon, type TabDef } from "../parts.ts";
import { mayBuild, store, subscribe } from "./store.ts";
import { worldAskWindow } from "./ask-window.ts";
import { multiplayer } from "./multiplayer.ts";
import { createWorldTab } from "./world-tab.ts";

const TABS: TabDef[] = [
  { id: "chat", label: "Talk" },
  { id: "world", label: "World" },
  { id: "share", label: "Share" },
  { id: "follow", label: "Follow" },
  { id: "live", label: "Live" },
];
const GUEST: Tab[] = ["chat", "world", "follow", "live"];

export type OwnPanel = {
  box: HTMLElement;
  back: HTMLButtonElement;
  tabs: ReturnType<typeof createTabs>;
  /** Where Build puts its Build and Play switch, and beside it where Play puts what only a builder has (reset). */
  modes: HTMLElement;
  beside: HTMLElement;
  /** Where Play puts the buttons that apply now. Hidden while it holds none that show. */
  actions: HTMLElement;
  /** Where Build puts the builder: scenes, things, rules, settings and Ask. */
  builder: HTMLElement;
};
let made: OwnPanel | null = null;
/** The panel, for the parts that fill it. They come up after it. */
export const ownPanel = (): OwnPanel => made!;

export function createOwnPanel(ctx: Ctx, signIn: () => void): OwnPanel {
  const use = ctx.use as Partial<Services>;
  const box = el("aside", "panel glass own-panel", { "aria-label": "World", "data-mode": store.mode });
  const head = createHead(ctx, signIn);
  const back = el("button", "btn-quiet own-back", { type: "button", "aria-label": "Back to Everyone" }, icon("back", 14), "Everyone");
  const owner = el("span", "panel-owner");
  const count = el("span", "panel-count");
  head.facts.append(owner, count);

  const modes = el("div", "own-mode");
  const beside = el("div", "own-beside");
  const modeRow = el("div", "own-modes", {}, modes, beside);
  modeRow.hidden = true;
  const actions = el("div", "own-actions", { role: "group", "aria-label": "Play" });
  actions.hidden = true;
  const tabs = createTabs(ctx, TABS, box);
  const play = el("div", "own-playing", {}, tabs.bar, ...tabs.views);
  const builder = el("div", "own-builder");
  const ask = el("div", "own-world-ask", { role: "region", "aria-label": "World builder" });
  ask.hidden = true;
  let ai: ReturnType<typeof worldAskWindow> | undefined;
  const members = multiplayer(ctx);
  box.append(back, head.root, members.button, modeRow, ask, actions, play, builder);
  ctx.ui.append(box);

  const account = (who: { name: string } | null): void => {
    head.account(who);
    tabs.allow(who ? TABS.map((t) => t.id) : GUEST, who ? "chat" : "world");
  };
  /** Everyone the world shows, and the person themself once they are in it: a guest is seen too. */
  const inside = (): number => (use.net?.people().size ?? 0) + (use.net?.connected() ? 1 : 0);
  const facts = (): void => {
    const world = store.world;
    head.title.textContent = world?.name ?? "";
    box.setAttribute("aria-label", world?.name ?? "World");
    owner.textContent = world?.owner.name ?? "";
    const n = inside();
    count.textContent = `${n} inside`;
    count.hidden = n === 0;
  };

  ctx.on("meta", (meta) => { account(meta.me); facts(); });
  ctx.on("tell", (told) => {
    if (told.type === "ready") account(told.guest ? null : told.me);
    if (told.type === "ready" || told.type === "people" || told.type === "person" || told.type === "gone") facts();
  });
  ctx.on("net", facts);
  subscribe((what) => {
    if (what === "world") facts();
    if (what === "mode" || what === "world" || what === "scene") {
      box.dataset.mode = store.mode === "build" && mayBuild() ? "build" : "play";
      modeRow.hidden = !mayBuild() || !store.scene;
      ask.hidden = modeRow.hidden || !ctx.inEgg;
      if (!ask.hidden && ctx.own && !ai) {
        ai = worldAskWindow(ctx, ctx.own);
        ask.append(ai.button);
      }
      ai?.allow(!ask.hidden);
    }
  });

  made = { box, back, tabs, modes, beside, actions, builder };
  tabs.slot("share").prepend(members.share);
  createWorldTab(ctx, tabs.slot("world"), inside);
  return made;
}
