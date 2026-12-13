// The Live tab: every rooted share in the world, far or near. Choosing one flies the person to stand before its
// host, which is also near enough to be given its picture and sound. A game opens where the person stands.
import * as THREE from "three";
import type { Share } from "@egg/schema/world";
import { CAMERA, OVERHEAD, VIEW, clamp } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import { sharePosition } from "./screens.ts";
import { openSharePicture } from "./share-viewer.ts";
import { openTable } from "./game-table.ts";
import { countOf } from "./games-data.ts";
import { el, icon, iconButton } from "./parts.ts";
import { kindIcon } from "./share-dom.ts";
import { joinLink } from "./own/join-link.ts";
import { get, list, me, onChange, shareAt, watching } from "./shares.ts";

/** How far from the host the person is put down, and the view's distance once there. */
const STAND = Math.max(16, OVERHEAD.screen.width * 1.45);
const RADIUS = 22;

/** Flies to the person's own side of a host, at the host's height, facing what floats above them. */
function goTo(ctx: Ctx, share: Share): void {
  const host = new THREE.Vector3();
  if (!shareAt(ctx, share, host)) return;
  if (ctx.me.rooted) return ctx.toast("Stop sharing to move");
  let ox = ctx.me.pos.x - host.x;
  let oz = ctx.me.pos.z - host.z;
  const planar = Math.hypot(ox, oz);
  if (planar < 0.01) { ox = -Math.sin(ctx.me.yaw); oz = -Math.cos(ctx.me.yaw); } else { ox /= planar; oz /= planar; }
  const to = { x: host.x + ox * STAND, y: clamp(host.y, ctx.me.limits.minY, ctx.me.limits.maxY), z: host.z + oz * STAND };
  const target = sharePosition(share.id) ?? host;
  const dx = to.x - target.x, dz = to.z - target.z;
  const up = target.y - (to.y + VIEW.lookHeight);
  const yaw = Math.atan2(dx, dz);
  const pitch = clamp(Math.atan2(up, Math.hypot(dx, dz)), CAMERA.pitchMin, CAMERA.pitchMax);
  const far = Math.hypot(to.x - ctx.me.pos.x, to.y - ctx.me.pos.y, to.z - ctx.me.pos.z);
  void ctx.use.land?.load(to.x, to.z).catch(() => undefined);
  void ctx.use.fly.to({ ...to, yaw, pitch, radius: RADIUS }, clamp(Math.round(far * 26), 700, 1800));
}

function choose(ctx: Ctx, id: string): void {
  const share = get(id);
  if (!share) return;
  if (share.kind === "game" && share.thing) return openTable(ctx, share);
  if (openSharePicture(share)) return;
  if (share.host === me()) return ctx.use.panel.show("share");
  goTo(ctx, share);
}

/** Screens, cameras and voices first, then games. In each: this page's own, the most watched, the newest, by title. */
function ordered(filter: string): Share[] {
  const self = me();
  const q = filter.trim().toLowerCase();
  const game = (s: Share): number => Number(s.kind === "game");
  return list()
    .filter((s) => s.role === "origin")
    .filter((s) => !q || s.title.toLowerCase().includes(q) || (s.kind === "game" && s.hostName.toLowerCase().includes(q)))
    .sort((a, b) => game(a) - game(b) || Number(b.host === self) - Number(a.host === self) || (game(a) ? 0 : b.viewers - a.viewers) || b.at - a.at || a.title.localeCompare(b.title));
}

export function init(ctx: Ctx): void {
  let draw: (() => void) | null = null;

  /** Builds the tab the first time the panel is there to take it. Returns how to draw it again. */
  const build = (): (() => void) | null => {
    if (!ctx.use.panel) return null;
    const filter = el("input", "", { type: "search", placeholder: "Find", "aria-label": "Find", autocomplete: "off", spellcheck: "false", maxlength: "96" });
    filter.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); filter.blur(); } });
    const finder = el("label", "search-field", {}, icon("search", 16), filter);
    const rows = el("div", "list panel-list");
    const copy = iconButton("copy", "Copy room invite link", { press: () => {
      const room = ctx.use.net.room();
      if (!ctx.use.net.connected() || !room) return;
      const { x, y, z } = ctx.me.pos;
      const url = new URL("/world", location.origin);
      url.search = new URLSearchParams({ room: String(room), x: String(Math.round(x)), y: String(Math.round(y)), z: String(Math.round(z)) }).toString();
      void navigator.clipboard.writeText(url.href).then(() => ctx.toast("Copied"), () => ctx.toast("Couldn’t copy the room link"));
    } });
    ctx.use.panel.slot("live").append(el("div", "stack", {}, finder, rows), joinLink(ctx, copy));
    let drawn: string | null = null;
    const redraw = (): void => {
      copy.disabled = !ctx.use.net.connected() || !ctx.use.net.room();
      const shares = ordered(filter.value);
      // Counts change all the time: the rows are made again only when what they say has.
      const key = shares.map((s) => `${s.id}|${s.title}|${s.hostName}|${countOf(s)}|${watching(s.id)}`).join("\n");
      if (key === drawn) return;
      drawn = key;
      rows.replaceChildren(...shares.map((share) => {
        const words = el("span", "row-text", {}, el("span", "row-title", {}, share.title), el("span", "row-sub", {}, share.hostName));
        const row = el("button", "row", { type: "button" }, kindIcon(share.kind), words, el("span", "pill", {}, countOf(share)));
        if (watching(share.id)) row.dataset.active = "";
        row.addEventListener("click", () => choose(ctx, share.id));
        return row;
      }));
      if (!shares.length) rows.append(el("p", "empty", {}, "Nothing live"));
      // With nothing to find among, the field is not there.
      finder.hidden = !filter.value && shares.length < 5;
    };
    filter.addEventListener("input", redraw);
    return redraw;
  };
  const render = (): void => void (draw ??= build())?.();

  // The panel is another part's: its slot is asked for only once everything has come up.
  queueMicrotask(render);
  ctx.on("tab", render);
  ctx.on("net", render);
  onChange(render);
}
