// What floats above heads: each share as a flat picture facing whoever looks, a small bubble with an icon where this
// page gets no picture, and the circle on the ground under whoever is rooted by what they share.
import * as THREE from "three";
import { WORLD_TALK, type Share, type ShareKind } from "@egg/schema/world";
import { thumbUrl } from "./api.ts";
import { CAMERA, OVERHEAD, STYLE, VIEW, clamp, ease } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { FONT, canvasOf, drawIcon, loadImage, roundRect, textureOf } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";
import { openSharePicture, updateSharePicture } from "./share-viewer.ts";
import { pictureOf } from "./media.ts";
import { tableFace } from "./game-face.ts";
import { openTable } from "./game-table.ts";
import { centreOf, hostAt, list, me, onChange, watching } from "./shares.ts";

/** How each kind is drawn where there is no picture: its icon and its colour. */
export const KIND_LOOK: Record<ShareKind, { icon: IconName; colour: string }> = {
  screen: { icon: "screen", colour: "#4d6bfa" },
  camera: { icon: "camera", colour: "#f2489b" },
  audio: { icon: "voice", colour: "#21c26b" },
  voice: { icon: "voice", colour: "#21c26b" },
  game: { icon: "game", colour: "#8c5cf5" },
};
const BUBBLE = { w: 384, h: 280, wide: OVERHEAD.screen.width * 0.43, small: OVERHEAD.screen.width * 0.39, opacity: 0.96 } as const;
const BOB = { live: { rate: 1.3, by: 0.7 }, rest: { rate: 1.1, by: 0.18 } } as const;
const CIRCLE = { colour: "#f2489b", ring: 3.4, fill: 0.09, edge: 0.42, lift: 1.3 } as const;
const FOLLOW = 8;
/** Looking at a screen, the view goes to the person's own eyes at this rate, and the figure is out of the way. */
const FOCUS_RATE = 8.5;
/** A game's picture is easy to hit: an unseen plane this much larger takes the click. */
const HIT_MARGIN = 3.2;

type Entry = {
  share: Share; group: THREE.Group; face: Billboard; glow: THREE.Mesh; hit: THREE.Mesh | null;
  at: THREE.Vector3; placed: boolean; aspect: number;
  video: HTMLVideoElement | null; film: THREE.VideoTexture | null;
  /** A game's picture, and the address it was read from. */
  still: THREE.Texture | null; stillFrom: string;
};
type Focus = { id: string; there: boolean };

const entries = new Map<string, Entry>();
const circles = new Map<string, THREE.Group>();
const bubbles = new Map<string, THREE.CanvasTexture>();
let focus: Focus | null = null;
/** How far the view has gone to the person's own eyes for a screen: 0 to 1. */
let mix = 0;
/** A thing is being read: the view is travel's to push in, not this file's. */
let reading = false;

/** The share the view was flown to, if it is still on it. */
export const focused = (): string | null => focus?.id ?? null;

const soundOnly = (kind: ShareKind): boolean => kind === "audio" || kind === "voice";
const widthOf = (kind: ShareKind): number => (kind === "screen" ? OVERHEAD.screen.width : kind === "game" ? OVERHEAD.game.width : kind === "voice" ? OVERHEAD.voice.width : OVERHEAD.av.width);

/** Where a share hangs beside its host. World axes, not the way the host faces. A game moves aside only for another share. */
function lane(share: Share): { x: number; y: number; z: number } {
  if (share.kind === "screen") return { x: 0, y: 0, z: 0 };
  if (share.kind === "voice") return { x: OVERHEAD.voice.x, y: 0, z: OVERHEAD.voice.z };
  if (share.kind !== "game") return { x: OVERHEAD.av.x, y: 0, z: OVERHEAD.av.z };
  for (const e of entries.values()) if (e.share.host === share.host && e.share.id !== share.id) return { x: OVERHEAD.game.x, y: OVERHEAD.game.y, z: OVERHEAD.game.z };
  return { x: 0, y: 0, z: 0 };
}

/** The small speech bubble with a kind's icon: a share this page is not shown. `full` adds the pill. */
function bubble(kind: ShareKind, full: boolean): THREE.CanvasTexture {
  const k = `${kind}:${full}`;
  const made = bubbles.get(k);
  if (made) return made;
  const { icon, colour } = KIND_LOOK[kind];
  const { canvas, g } = canvasOf(BUBBLE.w, BUBBLE.h);
  // The same soft pill as a spoken bubble: white, no outline, its tail and its shadow in the kind's colour.
  g.save();
  g.shadowColor = `${colour}47`;
  g.shadowBlur = 22;
  g.shadowOffsetY = 10;
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(BUBBLE.w * 0.3, BUBBLE.h - 86);
  g.quadraticCurveTo(BUBBLE.w * 0.34, BUBBLE.h - 40, BUBBLE.w * 0.4, BUBBLE.h - 30);
  g.quadraticCurveTo(BUBBLE.w * 0.455, BUBBLE.h - 46, BUBBLE.w * 0.5, BUBBLE.h - 86);
  g.closePath();
  g.fill();
  g.fillStyle = STYLE.white;
  roundRect(g, 42, 26, BUBBLE.w - 84, BUBBLE.h - 90, 58);
  g.fill();
  g.restore();
  drawIcon(g, icon, BUBBLE.w * 0.5 - 56, BUBBLE.h * 0.43 - 56, 112, colour);
  if (full) {
    g.font = `700 22px ${FONT}`;
    const width = Math.max(88, g.measureText("FULL").width + 36);
    const left = BUBBLE.w - width - 42;
    roundRect(g, left, 36, width, 42, 21);
    g.fillStyle = CIRCLE.colour;
    g.fill();
    g.fillStyle = STYLE.white;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("FULL", left + width / 2, 58);
  }
  const texture = textureOf(canvas);
  bubbles.set(k, texture);
  return texture;
}

function filmOf(video: HTMLVideoElement): THREE.VideoTexture {
  const film = new THREE.VideoTexture(video);
  film.colorSpace = THREE.SRGBColorSpace;
  film.generateMipmaps = false;
  film.minFilter = film.magFilter = THREE.LinearFilter;
  return film;
}

/** Reads a game's picture once for each address it has. */
function readStill(e: Entry): void {
  const thing = e.share.thing;
  const url = (thing && thumbUrl(thing.id, thing.thumb)) ?? "";
  if (url === e.stillFrom) return;
  e.stillFrom = url;
  e.still?.dispose();
  e.still = null;
  if (!url) return;
  void loadImage(url).then((image) => {
    if (!image || e.stillFrom !== url || entries.get(e.share.id) !== e) return;
    e.still = new THREE.Texture(image);
    e.still.colorSpace = THREE.SRGBColorSpace;
    e.still.needsUpdate = true;
    e.aspect = clamp(image.naturalWidth / Math.max(1, image.naturalHeight), 0.6, 2.4);
  });
}

function add(ctx: Ctx, share: Share): Entry {
  const group = new THREE.Group();
  const face = ctx.billboard(bubble(share.kind, false), BUBBLE.wide, BUBBLE.wide * (BUBBLE.h / BUBBLE.w), { opacity: BUBBLE.opacity, fog: false, depthTest: false, order: 11 });
  group.add(face);
  group.visible = false;
  ctx.layers.screens.add(group);
  const lighting = ctx.displays.attach(face, 1, 1, () => focus?.id === share.id);
  lighting.glow.visible = false;
  face.material.addEventListener("dispose", lighting.remove);
  const e: Entry = { share, group, face, glow: lighting.glow, hit: null, at: new THREE.Vector3(), placed: false, aspect: share.aspect || 16 / 9, video: null, film: null, still: null, stillFrom: "" };
  const shown = (): boolean => group.visible;
  if (share.kind === "game") {
    e.hit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
    face.add(e.hit);
    ctx.pickables.add({ mesh: e.hit, priority: 12, shown, pick: () => openTable(ctx, e.share) });
  } else {
    // Drawn over everything, so a click on it is a click on it whatever stands nearer.
    ctx.pickables.add({ mesh: face, priority: 10, shown, pick: () => { if (!openSharePicture(e.share)) look(ctx, e); } });
  }
  return e;
}

function remove(ctx: Ctx, e: Entry): void {
  entries.delete(e.share.id);
  e.film?.dispose();
  e.still?.dispose();
  // The bubbles are shared between screens: the drop must not take one with it.
  e.face.material.map = null;
  ctx.drop(e.group);
  if (focus?.id === e.share.id) letGo(ctx);
}

function circle(ctx: Ctx): THREE.Group {
  const radius = WORLD_TALK.shareRadius;
  const flat = (geometry: THREE.BufferGeometry, opacity: number, order: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(CIRCLE.colour), transparent: true, opacity, side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = order;
    return mesh;
  };
  const group = new THREE.Group();
  group.add(flat(new THREE.CircleGeometry(radius, 96), CIRCLE.fill, 3), flat(new THREE.RingGeometry(radius - CIRCLE.ring, radius, 96), CIRCLE.edge, 4));
  group.visible = false;
  ctx.layers.anchors.add(group);
  return group;
}

/** Makes what is drawn match what is shared. */
function settle(ctx: Ctx): void {
  const now = list();
  const ids = new Set(now.map((s) => s.id));
  for (const e of [...entries.values()]) if (!ids.has(e.share.id)) remove(ctx, e);
  for (const share of now) {
    const e = entries.get(share.id);
    if (e) e.share = share;
    else entries.set(share.id, add(ctx, share));
  }
  const rooted = new Set(now.filter((s) => s.role === "origin").map((s) => s.host));
  for (const [host, group] of circles) if (!rooted.has(host)) { ctx.drop(group); circles.delete(host); }
  for (const host of rooted) if (!circles.has(host)) circles.set(host, circle(ctx));
}

/**
 * Flies the person to stand before someone else's screen, on the side they were on, level with it and looking at
 * it. The view then goes to their own eyes, so the screen fills it. The view's distance is left as it was: it is
 * what Escape gives back.
 */
function look(ctx: Ctx, e: Entry): void {
  const share = e.share;
  const host = new THREE.Vector3();
  if (share.host === me() || ctx.me.rooted || !hostAt(ctx, share.host, host)) return;
  const quiet = soundOnly(share.kind);
  const width = quiet ? BUBBLE.small : widthOf(share.kind);
  const height = quiet ? width * (BUBBLE.h / BUBBLE.w) : width / e.aspect;
  const off = lane(share);
  const target = new THREE.Vector3(host.x + off.x, host.y + off.y + (quiet ? OVERHEAD.screen.restY : OVERHEAD.screen.liveY), host.z + off.z);
  let ax = target.x - ctx.me.pos.x;
  let az = target.z - ctx.me.pos.z;
  const planar = Math.hypot(ax, az);
  if (planar < 0.01) { ax = Math.sin(ctx.me.yaw); az = Math.cos(ctx.me.yaw); } else { ax /= planar; az /= planar; }
  const back = Math.max(16, width * 0.82, height * 1.58);
  const to = { x: target.x - ax * back, y: clamp(target.y - VIEW.lookHeight, ctx.me.limits.minY, ctx.me.limits.maxY), z: target.z - az * back };
  const yaw = Math.atan2(-ax, -az);
  const pitch = clamp(Math.atan2(target.y - (to.y + VIEW.lookHeight), back), CAMERA.pitchMin, CAMERA.pitchMax);
  const far = Math.hypot(to.x - ctx.me.pos.x, to.y - ctx.me.pos.y, to.z - ctx.me.pos.z);
  const mine: Focus = { id: share.id, there: false };
  // The flight ends any reading, and says so, before this is the focus.
  const flight = ctx.use.fly.to({ ...to, yaw, pitch }, clamp(far * 26, 420, 1400));
  focus = mine;
  void flight.then((arrived) => {
    if (focus !== mine) return;
    if (arrived) mine.there = true;
    else focus = null;
  });
}

function letGo(ctx: Ctx): void {
  const was = focus;
  focus = null;
  if (was && !was.there) ctx.use.fly.letGo();
}

export function init(ctx: Ctx): void {
  onChange(() => settle(ctx));
  ctx.onEscape(() => { if (!focus) return false; letGo(ctx); return true; });
  ctx.on("read", ({ thing }) => { reading = thing !== null; if (reading) { focus = null; mix = 0; } });

  const host = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const target = new THREE.Vector3();
  ctx.frame((dt, t) => {
    updateSharePicture();
    if (focus?.there) {
      const arrived = entries.get(focus.id);
      if (ctx.me.moving || (arrived && openSharePicture(arrived.share))) focus = null;
    }
    // While a thing is read the view is pushed in by whoever reads it. Otherwise it is at rest, and this may.
    if (!reading && (mix > 0 || focus)) {
      mix += ((focus ? 1 : 0) - mix) * ease(dt, FOCUS_RATE);
      if (!focus && mix < 0.002) mix = 0;
      ctx.me.firstPerson = mix;
    }
    const self = me();
    for (const e of entries.values()) {
      const { share, face } = e;
      if (!hostAt(ctx, share.host, host)) { e.group.visible = false; continue; }
      const given = share.host === self || watching(share.id);

      const video = given && share.kind !== "game" ? pictureOf(share.id) : null;
      if (video !== e.video) { e.film?.dispose(); e.film = video ? filmOf(video) : null; e.video = video; }
      if (share.kind === "game" && given) readStill(e);
      const playing = !!video && video.videoWidth > 0 && video.videoHeight > 0;
      // The picture's own shape, once it is known, is the screen's.
      if (playing) e.aspect = video.videoWidth / video.videoHeight;
      const picture = playing ? e.film : share.kind === "game" && given ? tableFace(share, e.still, e.aspect) : null;

      let map: THREE.Texture;
      let width: number;
      let height: number;
      if (picture) {
        map = picture;
        width = widthOf(share.kind);
        height = width / Math.max(0.1, e.aspect);
      } else {
        // Inside the circle of a share that already has all the viewers it may, the bubble says so.
        const full = !given && share.viewers >= share.max && hostAt(ctx, centreOf(share), centre)
          && Math.hypot(ctx.me.pos.x - centre.x, ctx.me.pos.z - centre.z) <= WORLD_TALK.shareRadius;
        map = bubble(share.kind, full);
        width = soundOnly(share.kind) ? BUBBLE.small : BUBBLE.wide;
        height = width * (BUBBLE.h / BUBBLE.w);
      }
      if (face.material.map !== map) { face.material.map = map; face.material.needsUpdate = true; }
      e.glow.visible = !!picture;
      face.scale.set(width, height, 1);
      face.renderOrder = picture ? 10 : 11;
      e.hit?.scale.set((width + HIT_MARGIN) / width, (height + HIT_MARGIN) / height, 1);

      const off = lane(share);
      const bob = picture ? BOB.live : BOB.rest;
      target.set(host.x + off.x, host.y + off.y + (picture ? OVERHEAD.screen.liveY : OVERHEAD.screen.restY) + Math.sin(t * bob.rate) * bob.by, host.z + off.z);
      if (e.placed) e.at.lerp(target, ease(dt, FOLLOW));
      else { e.at.copy(target); e.placed = true; }
      e.group.position.copy(e.at);
      e.group.visible = true;
      // A bubble far off fades with everything else. A picture is only ever near.
      face.material.opacity = picture ? 1 : BUBBLE.opacity * ctx.fadeAt(ctx.camera.position.distanceTo(e.at));
    }
    for (const [id, group] of circles) {
      group.visible = hostAt(ctx, id, host);
      if (group.visible) group.position.set(host.x, host.y + CIRCLE.lift, host.z);
    }
  });
}
