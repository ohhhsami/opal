// What floats above heads: each share as a flat picture facing whoever looks, a small bubble with an icon where this
// page gets no picture, and the circle on the ground under whoever is rooted by what they share.
import * as THREE from "three";
import { WORLD_TALK, type Share, type ShareKind } from "@egg/schema/world";
import { thumbUrl } from "./api.ts";
import { CAMERA, OVERHEAD, VIEW, clamp, ease } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { loadImage } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";
import { openSharePicture, updateSharePicture } from "./share-viewer.ts";
import { bubbleArt, ICON_ROOM } from "./bubble-art.ts";
import { overheadScale, placeAbove } from "./overhead.ts";
import { previewFrame } from "./preview-frame.ts";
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
const SHARE_ORDER: ShareKind[] = ["screen", "camera", "audio", "game", "voice"];
const ROW_GAP = 0.55;
const CIRCLE = { colour: "#f2489b", ring: 3.4, fill: 0.09, edge: 0.42, lift: 1.3 } as const;
/** Looking at a screen, the view goes to the person's own eyes at this rate, and the figure is out of the way. */
const FOCUS_RATE = 8.5;
/** A game's picture is easy to hit: an unseen plane this much larger takes the click. */
const HIT_MARGIN = ROW_GAP;

type Entry = {
  share: Share; group: THREE.Group; face: Billboard; glow: THREE.Mesh; hit: THREE.Mesh | null;
  width: number; height: number; aspect: number; frame: ReturnType<typeof previewFrame>;
  video: HTMLVideoElement | null; film: THREE.VideoTexture | null;
  /** A game's picture, and the address it was read from. */
  still: THREE.Texture | null; stillFrom: string;
};
type Focus = { id: string; there: boolean };

const entries = new Map<string, Entry>();
const rows = new Map<string, Entry[]>();
const circles = new Map<string, THREE.Group>();
const bubbles = new Map<string, THREE.CanvasTexture>();
let focus: Focus | null = null;
/** How far the view has gone to the person's own eyes for a screen: 0 to 1. */
let mix = 0;
/** A thing is being read: the view is travel's to push in, not this file's. */
let reading = false;

/** The share the view was flown to, if it is still on it. */
export const focused = (): string | null => focus?.id ?? null;

export function sharePosition(id: string): THREE.Vector3 | null {
  const entry = entries.get(id);
  return entry?.group.visible ? entry.group.position : null;
}

function bubble(kind: ShareKind, full: boolean): THREE.CanvasTexture {
  const key = `${kind}:${full}`;
  let texture = bubbles.get(key);
  if (!texture) {
    const { icon, colour } = KIND_LOOK[kind];
    texture = bubbleArt({ icon, full }, colour, ICON_ROOM).texture;
    bubbles.set(key, texture);
  }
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
  const face = ctx.billboard(bubble(share.kind, false), 1, 1, { opacity: 1, fog: false, depthTest: false, order: 11 });
  group.add(face);
  group.visible = false;
  ctx.layers.screens.add(group);
  const lighting = ctx.displays.attach(face, 1, 1, () => focus?.id === share.id);
  lighting.glow.visible = false;
  face.material.addEventListener("dispose", lighting.remove);
  const e: Entry = { share, group, face, glow: lighting.glow, hit: null, width: 1, height: 1, frame: previewFrame(face, KIND_LOOK[share.kind].colour), aspect: share.aspect || 16 / 9, video: null, film: null, still: null, stillFrom: "" };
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
  rows.clear();
  for (const e of entries.values()) {
    const row = rows.get(e.share.host);
    if (row) row.push(e);
    else rows.set(e.share.host, [e]);
  }
  for (const row of rows.values()) row.sort((a, b) => SHARE_ORDER.indexOf(a.share.kind) - SHARE_ORDER.indexOf(b.share.kind));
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
  if (share.host === me() || ctx.me.rooted || !e.group.visible) return;
  const target = e.group.position;
  const { x: width, y: height } = e.face.scale;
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
  ctx.frame((dt) => {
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
        const maxWidth = share.kind === "screen" ? OVERHEAD.screen.width : share.kind === "game" ? OVERHEAD.gameWidth : OVERHEAD.cameraWidth;
        width = Math.min(maxWidth, OVERHEAD.previewHeight * e.aspect);
        height = width / e.aspect;
      } else {
        // Inside the circle of a share that already has all the viewers it may, the bubble says so.
        const full = !given && share.viewers >= share.max && hostAt(ctx, centreOf(share), centre)
          && Math.hypot(ctx.me.pos.x - centre.x, ctx.me.pos.z - centre.z) <= WORLD_TALK.shareRadius;
        map = bubble(share.kind, full);
        width = OVERHEAD.iconWidth;
        height = width * ICON_ROOM.height / ICON_ROOM.width;
      }
      if (face.material.map !== map) { face.material.map = map; face.material.needsUpdate = true; }
      e.glow.visible = !!picture;
      e.frame.show(!!picture);
      e.width = width;
      e.height = height;
      face.renderOrder = picture ? 10 : 11;
    }
    for (const [id, row] of rows) {
      const base = ctx.use.shareBase(id);
      const wide = row.reduce((sum, e) => sum + e.width, ROW_GAP * (row.length - 1));
      const scale = base ? overheadScale(ctx, base, wide) : 1;
      let left = -wide / 2;
      for (const e of row) {
        e.group.visible = !!base;
        if (!base) continue;
        placeAbove(ctx, e.group.position, base, (left + e.width / 2) * scale, e.height * scale / 2);
        left += e.width + ROW_GAP;
        e.face.scale.set(e.width * scale, e.height * scale, 1);
        e.hit?.scale.set(1 + HIT_MARGIN / e.width, 1 + HIT_MARGIN / e.height, 1);
        e.face.material.opacity = e.glow.visible ? 1 : ctx.fadeAt(ctx.camera.position.distanceTo(base));
      }
    }
    for (const [id, group] of circles) {
      group.visible = hostAt(ctx, id, host);
      if (group.visible) group.position.set(host.x, host.y + CIRCLE.lift, host.z);
    }
  });
}
