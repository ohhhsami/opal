// Joining someone's circle and letting people into this page's own: who is near, what was asked, what was answered.
// The world keeps the rules; this is only what the panel needs to show them.
import * as THREE from "three";
import { WORLD_TALK, type Share, type ShareBrief, type ShareKind } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { get, hostAt, list, me, mine, onChange as onShares } from "./shares.ts";

export type Request = { anchor: string; who: string; name: string; kind: ShareKind };

const CHECK_SECONDS = 0.25;
/** The world's word that a circle is near holds a little past the edge this page measures. */
const EDGE_SLACK = 8;

const requests = new Map<string, Request>();
const listeners: (() => void)[] = [];
const launchers: ((kind: ShareKind) => void)[] = [];
let around: Share | null = null;
/** The circle the world last said this page is inside. */
let told = "";
let asking: ShareKind | null = null;
let pending: { anchor: ShareBrief; kind: ShareKind } | null = null;
/** A yes holds for a short while, once, for one circle. */
let yes: { host: string; until: number } | null = null;

export const onChange = (fn: () => void): void => void listeners.push(fn);
/** Called with what was asked for, the moment its host says yes. */
export const onYes = (fn: (kind: ShareKind) => void): void => void launchers.push(fn);
const changed = (): void => { for (const fn of listeners) fn(); };

/** Someone else's rooted share whose circle the person stands in. Null for whoever is rooted themselves. */
export const near = (): Share | null => around;
/** Already sharing inside that circle: more may be added without asking again. */
export const member = (): boolean => !!around && mine().some((s) => s.role === "member" && s.anchorHost === around!.host);
const allowed = (): boolean => !!around && !!yes && yes.host === around.host && yes.until > Date.now();
/** Sharing here needs its host's yes first. */
export const mustAsk = (): boolean => !!around && !member() && !allowed();
export const waiting = (): { anchor: ShareBrief; kind: ShareKind } | null => pending;
/** Those asking to join this page's circle. */
export const asked = (): Request[] => [...requests.values()];

export function ask(ctx: Ctx, kind: ShareKind): void {
  if (!around) return;
  asking = kind;
  ctx.use.net.send({ type: "join:ask", anchor: around.id, kind });
}
export function cancel(ctx: Ctx): void {
  if (pending) ctx.use.net.send({ type: "join:cancel", anchor: pending.anchor.id });
}
export function decide(ctx: Ctx, request: Request, answer: boolean): void {
  ctx.use.net.send({ type: "join:decide", anchor: request.anchor, who: request.who, yes: answer });
  requests.delete(request.who);
  changed();
}
/** Puts out a share inside this page's circle. */
export const putOut = (ctx: Ctx, share: string): void => void ctx.use.net.send({ type: "join:kick", share });

export function init(ctx: Ctx): void {
  const at = new THREE.Vector3();
  const inside = (share: Share, slack = 0): number | null => {
    if (!hostAt(ctx, share.host, at)) return null;
    const d = at.distanceTo(ctx.me.pos);
    return d <= WORLD_TALK.shareRadius + slack ? d : null;
  };
  const look = (): void => {
    let best: Share | null = null;
    let bestD = Infinity;
    const self = me();
    // Whoever is rooted has a circle of their own and joins nobody's.
    if (self && !ctx.me.rooted) {
      for (const share of list()) {
        if (share.role !== "origin" || share.host === self) continue;
        const d = inside(share);
        if (d !== null && (d < bestD || (d === bestD && share.at < best!.at))) { best = share; bestD = d; }
      }
      const named = best ? undefined : get(told);
      if (named && named.role === "origin" && named.host !== self && inside(named, EDGE_SLACK) !== null) best = named;
    }
    if (!best) told = "";
    const moved = best?.id !== around?.id;
    around = best;
    if (moved) changed();
  };

  let since = 0;
  ctx.frame((dt) => {
    since += dt;
    if (since < CHECK_SECONDS) return;
    since = 0;
    look();
  });

  onShares(() => {
    for (const [who, request] of requests) if (!get(request.anchor)) requests.delete(who);
    if (pending && !get(pending.anchor.id)) pending = null;
    // A yes is spent by the share it let in, and gone with the circle it was for.
    if (yes && (mine().some((s) => s.role === "member" && s.anchorHost === yes!.host) || !list().some((s) => s.role === "origin" && s.host === yes!.host))) yes = null;
    look();
    changed();
  });

  const clear = (): void => { requests.clear(); pending = null; yes = null; asking = null; told = ""; around = null; changed(); };
  ctx.on("net", ({ connected }) => { if (!connected) clear(); });
  ctx.on("tell", (m) => {
    switch (m.type) {
      case "ready": return clear();
      case "gone": if (requests.delete(m.id)) changed(); return;
      case "join:needed": told = m.anchor.id; yes = null; ctx.toast(m.message); look(); return changed();
      case "join:asked": requests.set(m.who, { anchor: m.anchor, who: m.who, name: m.name, kind: m.kind }); return changed();
      case "join:waiting": pending = { anchor: m.anchor, kind: asking ?? "screen" }; ctx.toast("Asked"); return changed();
      case "join:cancelled":
        if (m.who === me()) { pending = null; if (m.message) ctx.toast(m.message); } else requests.delete(m.who);
        return changed();
      case "join:answer": {
        pending = null;
        ctx.toast(m.message);
        if (m.yes && m.anchor) yes = { host: m.anchor.host, until: Date.now() + WORLD_TALK.yesSeconds * 1000 };
        changed();
        if (m.yes) for (const fn of launchers) fn(m.kind);
        return;
      }
      case "kicked": yes = null; ctx.toast(m.message); return changed();
      default: return;
    }
  });
}
