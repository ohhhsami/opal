// Sound and picture, straight between people (plan/35-world.md): one connection per share and viewer. The world
// only passes the introductions, and only between a share's host and its audience. Only the host ever offers.
import * as THREE from "three";
import { loudness } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { capture, centreOf, get, hostAt, me, mine, onChange, watching } from "./shares.ts";

const RTC: RTCConfiguration = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] };
const RETRY_MS = 1200;
const RETRIES = 2;

type Signal = { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit };
/** One connection, and the candidates that came before it knew the other side. */
type Link = { pc: RTCPeerConnection; early: RTCIceCandidateInit[] };

/** What this page sends: share and viewer -> connection. */
const sending = new Map<string, Link>();
/** Who the world says gets each of this page's shares. */
const audiences = new Map<string, Set<string>>();
/** What this page receives: share -> connection. */
const receiving = new Map<string, Link>();
/** The picture of a share, playing: someone else's as it arrives, this page's own as it leaves. */
const pictures = new Map<string, HTMLVideoElement>();
const sounds = new Map<string, HTMLAudioElement>();
let holder: HTMLElement | null = null;

const key = (share: string, viewer: string): string => `${share} ${viewer}`;

/** A share's playing picture, when there is one. */
export const pictureOf = (share: string): HTMLVideoElement | null => pictures.get(share) ?? null;

/** Media elements must be in the page to play. They sit in one pixel, off the screen. */
function hold(element: HTMLMediaElement): void {
  if (!holder) {
    holder = document.createElement("div");
    holder.setAttribute("aria-hidden", "true");
    Object.assign(holder.style, { position: "fixed", left: "-9999px", top: "-9999px", width: "1px", height: "1px", opacity: "0", overflow: "hidden", pointerEvents: "none" });
    document.body.append(holder);
  }
  holder.append(element);
}
const play = (element: HTMLMediaElement): void => void element.play().catch(() => undefined);
function release(map: Map<string, HTMLMediaElement>, share: string): void {
  const element = map.get(share);
  if (!element) return;
  element.pause();
  element.srcObject = null;
  element.remove();
  map.delete(share);
}

function picture(share: string, stream: MediaStream): void {
  release(pictures, share);
  const video = document.createElement("video");
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.srcObject = stream;
  hold(video);
  pictures.set(share, video);
  play(video);
}
function sound(share: string, stream: MediaStream): void {
  release(sounds, share);
  const audio = document.createElement("audio");
  audio.autoplay = true;
  // Silent until the next frame says how near it is.
  audio.volume = 0;
  audio.muted = true;
  audio.srcObject = stream;
  hold(audio);
  sounds.set(share, audio);
  play(audio);
}

function close(map: Map<string, Link>, k: string): void {
  const link = map.get(k);
  if (!link) return;
  map.delete(k);
  link.pc.onicecandidate = link.pc.ontrack = link.pc.onconnectionstatechange = null;
  link.pc.close();
}

async function hear(link: Link, signal: Signal): Promise<void> {
  if (signal.sdp) {
    await link.pc.setRemoteDescription(signal.sdp);
    for (const ice of link.early.splice(0)) await link.pc.addIceCandidate(ice).catch(() => undefined);
  } else if (signal.ice) {
    if (link.pc.remoteDescription) await link.pc.addIceCandidate(signal.ice).catch(() => undefined);
    else link.early.push(signal.ice);
  }
}

/** Host: sends one of this page's shares to one of its audience. */
function offer(ctx: Ctx, share: string, to: string, tries = 0): void {
  const stream = capture(share);
  if (!stream) return;
  const k = key(share, to);
  close(sending, k);
  const pc = new RTCPeerConnection(RTC);
  const link: Link = { pc, early: [] };
  sending.set(k, link);
  for (const track of stream.getTracks()) pc.addTrack(track, stream);
  // The viewer has nothing to add a candidate to until the offer has reached them: candidates wait for it.
  let offered = false;
  const waiting: RTCIceCandidateInit[] = [];
  const tell = (ice: RTCIceCandidateInit): void => void ctx.use.net.send({ type: "rtc", to, share, data: { ice } });
  pc.onicecandidate = (e) => { if (e.candidate) { if (offered) tell(e.candidate.toJSON()); else waiting.push(e.candidate.toJSON()); } };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState !== "failed" || sending.get(k) !== link) return;
    close(sending, k);
    if (tries < RETRIES) setTimeout(() => { if (audiences.get(share)?.has(to) && !sending.has(k)) offer(ctx, share, to, tries + 1); }, RETRY_MS);
  };
  void (async () => {
    await pc.setLocalDescription(await pc.createOffer());
    if (sending.get(k) !== link) return;
    ctx.use.net.send({ type: "rtc", to, share, data: { sdp: pc.localDescription?.toJSON() } });
    offered = true;
    for (const ice of waiting.splice(0)) tell(ice);
  })().catch(() => { if (sending.get(k) === link) close(sending, k); });
}

/** Viewer: takes a host's offer for a share this page is in the audience of. A new offer replaces the last. */
function answer(ctx: Ctx, share: string, from: string, signal: Signal): void {
  close(receiving, share);
  const pc = new RTCPeerConnection(RTC);
  const link: Link = { pc, early: [] };
  receiving.set(share, link);
  pc.onicecandidate = (e) => { if (e.candidate) ctx.use.net.send({ type: "rtc", to: from, share, data: { ice: e.candidate.toJSON() } }); };
  pc.ontrack = (e) => {
    if (receiving.get(share) !== link) return;
    // The picture is always silent: sound has its own element, so loudness and blocked playback are its own affair.
    if (e.track.kind === "video") picture(share, new MediaStream([e.track]));
    else sound(share, new MediaStream([e.track]));
  };
  void (async () => {
    await hear(link, signal);
    await pc.setLocalDescription(await pc.createAnswer());
    if (receiving.get(share) === link) ctx.use.net.send({ type: "rtc", to: from, share, data: { sdp: pc.localDescription?.toJSON() } });
  })().catch(() => { if (receiving.get(share) === link) close(receiving, share); });
}

/** Makes the connections match what is shared and who is in each audience. */
function settle(ctx: Ctx): void {
  for (const k of [...sending.keys()]) {
    const [share, to] = k.split(" ") as [string, string];
    if (!capture(share) || !audiences.get(share)?.has(to)) close(sending, k);
  }
  for (const [share, viewers] of audiences) {
    if (!get(share)) { audiences.delete(share); continue; }
    if (!capture(share)?.active) continue;
    for (const to of viewers) if (!sending.has(key(share, to))) offer(ctx, share, to);
  }
  for (const share of [...receiving.keys()]) if (!watching(share) || !get(share)) close(receiving, share);

  // This page's own picture plays here too, for the screen above its own head.
  const own = new Set(mine().filter((s) => (capture(s.id)?.getVideoTracks().length ?? 0) > 0).map((s) => s.id));
  for (const id of own) if (pictures.get(id)?.srcObject !== capture(id)) picture(id, capture(id)!);
  for (const id of [...pictures.keys()]) if (!own.has(id) && !receiving.has(id)) release(pictures, id);
  for (const id of [...sounds.keys()]) if (!receiving.has(id)) release(sounds, id);
}

export function init(ctx: Ctx): void {
  onChange(() => settle(ctx));

  ctx.on("tell", (m) => {
    if (m.type === "audience") {
      const viewers = audiences.get(m.id) ?? new Set<string>();
      for (const id of m.add) viewers.add(id);
      for (const id of m.remove) viewers.delete(id);
      audiences.set(m.id, viewers);
      return settle(ctx);
    }
    if (m.type !== "rtc") return;
    const share = get(m.share);
    const signal = (m.data && typeof m.data === "object" ? m.data : {}) as Signal;
    if (!share) return;
    if (share.host === me()) {
      const link = sending.get(key(m.share, m.from));
      if (link && signal.sdp?.type !== "offer") void hear(link, signal).catch(() => undefined);
    } else if (share.host === m.from) {
      if (signal.sdp?.type === "offer") { if (watching(m.share)) answer(ctx, m.share, m.from, signal); return; }
      const link = receiving.get(m.share);
      if (link && signal.ice) void hear(link, signal).catch(() => undefined);
    }
  });

  // Loudness is distance on the ground from the person to where the share is heard from, set every frame.
  const from = new THREE.Vector3();
  ctx.frame(() => {
    for (const [id, audio] of sounds) {
      const share = get(id);
      const known = !!share && hostAt(ctx, centreOf(share), from);
      const gain = known ? loudness(Math.hypot(ctx.me.pos.x - from.x, ctx.me.pos.z - from.z)) : 0;
      audio.volume = gain;
      audio.muted = gain <= 0.001;
    }
  });

  // A browser may refuse to play until the person has touched the page: any touch tries again.
  const retry = (): void => { for (const element of [...pictures.values(), ...sounds.values()]) if (element.paused) play(element); };
  addEventListener("pointerdown", retry, true);
  addEventListener("keydown", retry, true);
}
