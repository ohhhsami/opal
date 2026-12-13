// What people carry above their heads, as the world last told it, and what this page itself is sending out.
// The world decides everything: a capture is held here until the world says the share is this page's, and let go
// the moment it says the share ended.
import type * as THREE from "three";
import { slotOf, type Share, type ShareKind } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { init as media } from "./media.ts";
import { init as screens } from "./screens.ts";

type Slot = ReturnType<typeof slotOf>;
/** Sent to the world, not yet answered. A game has no stream. */
type Pending = { kind: ShareKind; stream: MediaStream | null; timer: number };

const ANSWER_MS = 8000;
const WATCHDOG_MS = 2000;

const all = new Map<string, Share>();
const watched = new Set<string>();
const captures = new Map<string, MediaStream>();
const pending = new Map<Slot, Pending>();
const listeners: (() => void)[] = [];
const enders: ((share: Share, asked: boolean) => void)[] = [];
/** Shares this page itself asked to end. */
const stopping = new Set<string>();
let self = "";
let stage: Ctx | null = null;

export const me = (): string => self;
/** Signed in, as far as is known: the world's own word once the line is up, what the page read of it before. */
export const signedIn = (ctx: Ctx): boolean => (self ? !!ctx.use.net.account() : !!ctx.meta?.me);
export const get = (id: string): Share | undefined => all.get(id);
export const list = (): Share[] => [...all.values()];
export const mine = (): Share[] => list().filter((s) => s.host === self);
export const watching = (id: string): boolean => watched.has(id);
/** What this page sends out for one of its own shares. */
export const capture = (id: string): MediaStream | null => captures.get(id) ?? null;
/** Sent and waiting for the world: this kind, or with none anything. */
export const starting = (kind?: ShareKind): boolean => (kind ? pending.get(slotOf(kind))?.kind === kind : pending.size > 0);
/** Called after anything here changed: the list, who watches, a capture, something starting. */
export const onChange = (fn: () => void): void => void listeners.push(fn);
/** Called when one of this page's own shares ended. `asked`: this page ended it, not the world. */
export const onEnded = (fn: (share: Share, asked: boolean) => void): void => void enders.push(fn);

/** Where a host is drawn now: this page's own person, or someone else's figure. False when nobody can say. */
export function hostAt(ctx: Ctx, host: string, out: THREE.Vector3): boolean {
  if (host === self) { out.copy(ctx.me.pos); return true; }
  const drawn = ctx.use.net?.drawnAt(host);
  if (drawn) { out.copy(drawn); return true; }
  const told = ctx.use.net?.people().get(host);
  if (told) out.set(told.x, told.y, told.z);
  return !!told;
}
/** Where a share is heard and counted from: its host, or for a share inside a circle the circle's middle. */
export const centreOf = (share: Share): string => (share.role === "member" && share.anchorHost ? share.anchorHost : share.host);

/** A share still has a place when its host is outside this visitor's avatar budget. */
export function shareAt(ctx: Ctx, share: Share, out: THREE.Vector3): boolean {
  if (hostAt(ctx, centreOf(share), out)) return true;
  const position = share.role === "member" ? get(share.anchor ?? "")?.position : share.position;
  if (position) out.set(position.x, position.y, position.z);
  return !!position;
}

const quiet = (stream: MediaStream | null): void => { for (const track of stream?.getTracks() ?? []) track.stop(); };

function changed(): void {
  if (stage) stage.me.rooted = mine().some((s) => s.role === "origin");
  for (const fn of listeners) fn();
}

function unhold(slot: Slot): Pending | null {
  const held = pending.get(slot) ?? null;
  if (held) { clearTimeout(held.timer); pending.delete(slot); }
  return held;
}
function hold(slot: Slot, kind: ShareKind, stream: MediaStream | null): void {
  quiet(unhold(slot)?.stream ?? null);
  // A start the world never answers is not left reading as starting for ever.
  const timer = window.setTimeout(() => { if (pending.get(slot)?.timer === timer) { quiet(unhold(slot)?.stream ?? null); changed(); } }, ANSWER_MS);
  pending.set(slot, { kind, stream, timer });
  changed();
}

/** Asks the world for a share. The stream is held until the world answers, and stopped if it says no. */
export function start(ctx: Ctx, kind: Exclude<ShareKind, "voice">, o: { title?: string; aspect?: number; stream?: MediaStream; thing?: string; anchor?: string }): boolean {
  const stream = o.stream ?? null;
  const sent = ctx.use.net.send({
    type: "share:start", kind, title: o.title, aspect: o.aspect, thing: o.thing, anchor: o.anchor,
    video: (stream?.getVideoTracks().length ?? 0) > 0, audio: (stream?.getAudioTracks().length ?? 0) > 0,
  });
  if (!sent) { quiet(stream); return false; }
  hold(slotOf(kind), kind, stream);
  return true;
}

/** The microphone that walks with the person. */
export function startVoice(ctx: Ctx, stream: MediaStream): boolean {
  if (!ctx.use.net.send({ type: "voice:start" })) { quiet(stream); return false; }
  hold("voice", "voice", stream);
  return true;
}

/** Ends one of this page's shares. The capture stops now; the share leaves the list when the world says so. */
export function stop(ctx: Ctx, id: string): void {
  const share = all.get(id);
  if (!share || share.host !== self) return;
  quiet(captures.get(id) ?? null);
  stopping.add(id);
  ctx.use.net.send(share.kind === "voice" ? { type: "voice:stop" } : { type: "share:stop", id });
}

/** Gives up something that was starting, of this kind or of any. */
export function giveUp(kind?: ShareKind): void {
  for (const slot of kind ? [slotOf(kind)] : [...pending.keys()]) quiet(unhold(slot)?.stream ?? null);
  changed();
}

function attach(ctx: Ctx, share: Share, stream: MediaStream): void {
  captures.set(share.id, stream);
  // The browser's own Stop sharing, or a device pulled out, ends the share.
  for (const track of stream.getTracks()) track.addEventListener("ended", () => { if (captures.get(share.id) === stream) stop(ctx, share.id); });
  if ((share.kind === "screen" || share.kind === "camera") && stream.getAudioTracks().length === 0) ctx.toast("No sound", 5200);
}

function ended(id: string, say = true): void {
  const share = all.get(id);
  all.delete(id);
  watched.delete(id);
  quiet(captures.get(id) ?? null);
  captures.delete(id);
  const asked = stopping.delete(id);
  if (say && share && share.host === self) for (const fn of enders) fn(share, asked);
}

function reset(): void {
  for (const id of [...all.keys()]) ended(id, false);
  for (const slot of [...pending.keys()]) quiet(unhold(slot)?.stream ?? null);
  watched.clear();
  changed();
}

export function init(ctx: Ctx): void {
  stage = ctx;
  ctx.use.shares = { all: list, mine, watching };

  ctx.on("tell", (m) => {
    switch (m.type) {
      // A new line to the world is a new person to it: nothing from before is still shared.
      case "ready": self = m.id; return reset();
      case "shares": {
        const now = new Set(m.shares.map((s) => s.id));
        for (const id of [...all.keys()]) if (!now.has(id)) ended(id);
        for (const share of m.shares) all.set(share.id, share);
        return changed();
      }
      case "share": {
        const share = m.share;
        const isNew = !all.has(share.id);
        all.set(share.id, share);
        if (isNew && share.host === self) {
          const held = pending.get(slotOf(share.kind));
          if (held && held.kind === share.kind) {
            unhold(slotOf(share.kind));
            if (held.stream) attach(ctx, share, held.stream);
          }
        }
        return changed();
      }
      case "share:end": ended(m.id); return changed();
      case "share:position": {
        const share = get(m.id);
        if (share) share.position = m.position;
        return;
      }
      case "watch": if (m.on) watched.add(m.id); else watched.delete(m.id); return changed();
      case "refused":
        if (m.what !== "share" && m.what !== "voice") return;
        ctx.toast(m.message);
        for (const slot of [...pending.keys()]) if ((slot === "voice") === (m.what === "voice")) quiet(unhold(slot)?.stream ?? null);
        return changed();
      // Inside someone's circle the world wants an ask first: what was captured for it is let go.
      case "join:needed": return giveUp(m.kind);
      default: return;
    }
  });
  ctx.on("net", ({ connected }) => { if (!connected) reset(); });

  // A capture that died without saying so takes its share with it.
  setInterval(() => { for (const [id, stream] of captures) if (!stream.active) stop(ctx, id); }, WATCHDOG_MS);

  screens(ctx);
  media(ctx);
}
