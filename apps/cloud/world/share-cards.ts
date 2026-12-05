// The cards of the Share tab: who asks to join this page's circle, who is sharing inside it, and what this page
// itself has live.
import { WORLD_TALK, slotOf, type Share } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { openSharePicture } from "./share-viewer.ts";
import { openTable } from "./game-table.ts";
import { el } from "./parts.ts";
import { KIND_LABEL, button, field, kindIcon, pill } from "./share-dom.ts";
import { asked, decide, near, putOut } from "./share-join.ts";
import { get, list, me, mine, stop } from "./shares.ts";

const ORDER = ["screen", "av", "voice", "game"] as const;

export function cards(ctx: Ctx): { requests: HTMLElement; group: HTMLElement; stack: HTMLElement; render(): void } {
  const requests = el("div", "stack");
  const group = el("div", "card");
  const stack = el("div", "stack");
  /** The share whose title is being typed. Its row is left alone until that is over. */
  let renaming = "";

  /** A name, what they want to add as its icon, and yes or no. */
  const drawRequests = (): void => {
    requests.replaceChildren(...asked().map((request) => el("div", "card share-row share-request", {},
      kindIcon(request.kind), el("span", "row-title", {}, request.name),
      button("btn-primary", { icon: "yes", label: "Yes", press: () => decide(ctx, request, true) }),
      button("btn-quiet", { icon: "close", label: "No", press: () => decide(ctx, request, false) }),
    )));
    requests.hidden = requests.childElementCount === 0;
  };

  /** The circle this page is the middle of, or is sharing inside: its title, how many it reaches, who is in it. */
  const drawGroup = (): void => {
    const own = mine();
    const origin = own.find((s) => s.role === "origin") ?? get(own.find((s) => s.role === "member")?.anchor ?? "") ?? near();
    const inside = origin ? list().filter((s) => s.role === "member" && s.anchorHost === origin.host) : [];
    group.hidden = !origin || inside.length === 0;
    if (!origin || group.hidden) return group.replaceChildren();
    group.replaceChildren(
      el("div", "share-row", {}, el("span", "row-text", {}, el("span", "row-title", {}, origin.title), el("span", "row-sub", {}, origin.hostName)), pill(`${origin.viewers}/${origin.max}`, "live")),
      ...inside.map((share) => {
        const row = el("div", "share-row", {}, kindIcon(share.kind), el("span", "row-title", {}, share.hostName));
        if (origin.host === me()) row.append(button("btn-quiet", { icon: "close", label: "Put out", press: () => putOut(ctx, share.id) }));
        return row;
      }),
    );
  };

  const rename = (share: Share, title: HTMLElement): void => {
    const input = field("Title", WORLD_TALK.titleMax);
    input.value = share.title;
    renaming = share.id;
    const done = (keep: boolean): void => {
      if (renaming !== share.id) return;
      renaming = "";
      const next = input.value.trim();
      if (keep && next && next !== share.title) ctx.use.net.send({ type: "share:title", id: share.id, title: next });
      drawStack();
    };
    // Heard before the field's own Escape, which leaves the field: leaving it any other way keeps what was typed.
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(true); else if (e.key === "Escape") done(false); }, true);
    input.addEventListener("blur", () => done(true));
    title.replaceWith(input);
    input.focus();
    input.select();
  };

  /** One row for each of this page's own shares: screen, then camera or voice, then the walking voice, then a game. */
  const drawStack = (): void => {
    if (renaming && get(renaming)) return;
    renaming = "";
    const own = mine().sort((a, b) => ORDER.indexOf(slotOf(a.kind)) - ORDER.indexOf(slotOf(b.kind)));
    stack.hidden = own.length === 0;
    stack.replaceChildren(...own.map((share) => {
      const title = el("span", "row-title", {}, share.title || KIND_LABEL[share.kind]);
      const row = el("div", "row share-row", {}, kindIcon(share.kind), title, pill(share.role === "member" ? "Joined" : "Live", "live"));
      if (share.thing) row.append(button("btn-quiet", { icon: "open", label: "Open", press: () => openTable(ctx, share) }));
      if (share.kind === "screen" || share.kind === "camera") row.append(button("btn-quiet", { icon: "open", label: "Open", press: () => openSharePicture(share) }));
      if (share.role === "origin") row.append(button("btn-quiet", { icon: "edit", label: "Rename", press: () => rename(share, title) }));
      row.append(button("btn-quiet", { icon: "stop", label: "Stop", press: () => stop(ctx, share.id) }));
      return row;
    }));
  };

  const render = (): void => { drawRequests(); drawGroup(); drawStack(); };
  render();
  return { requests, group, stack, render };
}
