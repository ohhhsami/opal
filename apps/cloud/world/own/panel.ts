// The panel of a world someone builds (plan/36-own-worlds.md). It is the world's own, not the shared world's: the
// world's name, its owner and how many are inside; Build or Play for whoever may build; the buttons that apply now
// (step into a body, ready, leave it, reset); then in Play the tabs Nearby and Live, and in Build the builder and
// nothing else. Play and Build fill the places made here. What is about the world itself (its address, who sees and
// builds it, its name, Remove) is the builder's World view, made here and shown there. Talk, with Chat thread in it,
// and Share are in the dock (dock.ts), which is not there in Build; Ask Opal is on Build's belt (belt.ts).
import { goesAway } from "../away.ts";
import type { Ctx, Services } from "../ctx.ts";
import { createHead, createTabs, el, icon, iconButton, type TabDef } from "../parts.ts";
import { mayBuild, store, subscribe } from "./store.ts";
import { multiplayer } from "./multiplayer.ts";
import { createWorldTab } from "./world-tab.ts";

const TABS: TabDef[] = [
  { id: "near", label: "Nearby" },
  { id: "live", label: "Live" },
];

export type OwnPanel = {
  box: HTMLElement;
  back: HTMLButtonElement;
  tabs: ReturnType<typeof createTabs>;
  /** Where Build puts its Build and Play switch, and beside it where Play puts what only a builder has (reset). */
  modes: HTMLElement;
  beside: HTMLElement;
  /** Where Play puts the buttons that apply now. Hidden while it holds none that show. */
  actions: HTMLElement;
  /** Where Build puts the builder: scenes, things, rules, settings and the world. */
  builder: HTMLElement;
  /** What is about the world itself, which the builder shows as its World view. */
  world: HTMLElement;
  /** A list that takes the panel over (Worlds, Games): its name and a way back, then `body`. One at a time. */
  page(label: string, opts?: { closed?: () => void }): OwnPage;
};
export type OwnPage = { body: HTMLElement; shown(): boolean; open(): void; close(): void };
let made: OwnPanel | null = null;
/** The panel, for the parts that fill it. They come up after it. */
export const ownPanel = (): OwnPanel => made!;

/** `share` is the dock's Share tab: inviting people to a private world is a tile with its kinds. */
export function createOwnPanel(ctx: Ctx, signIn: () => void, share: HTMLElement): OwnPanel {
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
  const world = el("div", "stack own-world");
  const members = multiplayer(ctx);
  box.append(back, head.root, members.button, modeRow, actions, play, builder);
  ctx.ui.append(box);
  goesAway(box);

  // The person's worlds and games are lists in the panel, as in the shared world. Here the panel has no tabs for
  // them, so the list stands in place of everything else in it until Back or Escape.
  let paged: OwnPage | null = null;
  const page = (label: string, opts: { closed?: () => void } = {}): OwnPage => {
    const out = iconButton("back", "Back");
    const body = el("div", "own-listing-body");
    const root = el("section", "own-listing", { "aria-label": label }, el("header", "own-listing-head", {}, out, el("strong", "panel-title", {}, label)), body);
    root.hidden = true;
    box.append(root);
    const self: OwnPage = {
      body,
      shown: () => !root.hidden,
      open() {
        if (paged !== self) paged?.close();
        paged = self;
        root.hidden = false;
        box.dataset.page = "";
      },
      close() {
        if (root.hidden) return;
        root.hidden = true;
        if (paged === self) { paged = null; delete box.dataset.page; }
        opts.closed?.();
      },
    };
    out.addEventListener("click", () => self.close());
    ctx.onEscape(() => { if (root.hidden) return false; self.close(); return true; });
    return self;
  };

  const account = (who: { name: string } | null): void => head.account(who);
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
    if (what === "mode") paged?.close();
    if (what === "mode" || what === "world" || what === "scene") {
      box.dataset.mode = store.mode === "build" && mayBuild() ? "build" : "play";
      modeRow.hidden = !mayBuild() || !store.scene;
    }
  });

  made = { box, back, tabs, modes, beside, actions, builder, world, page };
  share.prepend(members.share);
  createWorldTab(ctx, world, inside);
  return made;
}
