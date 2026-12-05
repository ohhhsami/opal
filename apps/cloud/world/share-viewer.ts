// A larger view of the same screen or camera that hangs above a character.
import type { Share } from "@egg/schema/world";
import { pictureOf } from "./media.ts";
import { el, iconButton } from "./parts.ts";
import { get, me, watching } from "./shares.ts";

let active: { id: string; dialog: HTMLDialogElement; video: HTMLVideoElement; status: HTMLElement } | null = null;

export function openSharePicture(share: Share): boolean {
  if (share.kind !== "screen" && share.kind !== "camera") return false;
  if (share.host !== me() && !watching(share.id)) return false;
  if (active?.id === share.id) return true;
  active?.dialog.close();
  const shut = iconButton("close", "Close", { keys: "Esc" });
  const title = share.title || share.hostName;
  const head = el("header", "thing-head", {}, el("strong", "thing-title", {}, title), shut);
  const video = el("video", "share-large-video");
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true; // The world's existing spatial audio continues once.
  const status = el("p", "share-connecting", { role: "status" }, "Connecting to the share…");
  const dialog = el("dialog", "share-viewer", { "aria-label": title }, head, el("div", "share-picture", {}, video, status));
  const opened = { id: share.id, dialog, video, status };
  const close = () => dialog.close();
  shut.addEventListener("click", close);
  dialog.addEventListener("click", e => { if (e.target === dialog) close(); });
  dialog.addEventListener("keydown", e => e.stopPropagation());
  dialog.addEventListener("close", () => {
    if (active === opened) active = null;
    video.pause();
    video.srcObject = null;
    dialog.remove();
  }, { once: true });
  active = opened;
  document.body.append(dialog);
  dialog.showModal();
  updateSharePicture();
  return true;
}

export function updateSharePicture(): void {
  if (!active || !active.dialog.open) return;
  const { id, dialog, video, status } = active;
  const share = get(id);
  if (!share || (share.host !== me() && !watching(id))) { dialog.close(); return; }
  const stream = pictureOf(id)?.srcObject ?? null;
  if (video.srcObject !== stream) {
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
  }
  status.hidden = !!stream && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
}
