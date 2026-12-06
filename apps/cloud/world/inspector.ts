// The inspector at the top right: the thing being read. Its picture, what kind it is, its title in the serif face,
// what it is about, whose it is, and Open. Inside Egg it sits at the bottom right, small, clear of Egg's own cards.
// It shows when a thing is read or a search result that stands nowhere yet is chosen, and is gone otherwise.
import type { WorldThing } from "@egg/schema/world";
import { thumbUrl } from "./api.ts";
import { accent } from "./config.ts";
import type { Ctx } from "./ctx.ts";
import type { IconName } from "./icon-paths.ts";
import { openThing } from "./opening.ts";
import { el, icon, iconButton } from "./parts.ts";
import { postView } from "./post-view.ts";

type Kinded = Pick<WorldThing, "kind" | "together">;
export const kindIcon = (of: Kinded): IconName => (of.kind === "post" ? "chat" : of.together ? "together" : of.kind === "document" ? "document" : "site");
export const kindWord = (of: Kinded): string => (of.kind === "post" ? "Post" : of.together ? "Together" : of.kind === "document" ? "Document" : "Website");

/** A thing's picture, or a tile in its colour with the icon of its kind when it has none. The frame is 16 by 10. */
export function picture(of: Kinded & Pick<WorldThing, "id" | "thumb">, iconSize: number): HTMLSpanElement {
  const frame = el("span", "picture");
  frame.style.setProperty("--tile", accent(of.id));
  const tile = (): void => frame.replaceChildren(icon(kindIcon(of), iconSize));
  const url = thumbUrl(of.id, of.thumb);
  if (!url) { tile(); return frame; }
  const image = el("img", "", { src: url, alt: "", decoding: "async", draggable: "false" });
  image.addEventListener("error", tile, { once: true });
  frame.append(image);
  return frame;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31_536_000], ["month", 2_592_000], ["week", 604_800], ["day", 86_400], ["hour", 3600], ["minute", 60]];
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
/** How long ago a time was, in words: "3 days ago", "yesterday", "now". */
export function ago(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const seconds = (then - Date.now()) / 1000;
  for (const [unit, size] of UNITS) if (Math.abs(seconds) >= size) return relative.format(Math.trunc(seconds / size), unit);
  return relative.format(0, "second");
}

/** What the inspector shows of a thing. A search result has no place and no count of opens yet. */
type Shown = Pick<WorldThing, "id" | "title" | "about" | "owner" | "kind" | "together" | "thumb" | "updatedAt" | "opens"> & { topic: string };

export function init(ctx: Ctx): void {
  const eyebrow = el("p", "group-name inspector-kind");
  const shut = iconButton("close", "Close", { className: "btn-quiet inspector-close", keys: "Esc" });
  const media = el("div", "inspector-media");
  const title = el("h2", "inspector-title");
  const about = el("p", "inspector-about");
  const topic = el("span", "inspector-topic");
  const ownerName = el("span");
  const owner = el("span", "with-icon", {}, icon("person", 12), ownerName);
  const when = el("time");
  const opens = el("span");
  const open = el("button", "btn-primary btn-wide inspector-open", { type: "button" }, "Open");
  // A helper's post is read here whole, with its replies. Until it has come, the start of it stands in.
  const post = postView(ago, (read) => {
    about.hidden = !!read || !about.textContent;
    if (read) eyebrow.textContent = read.post.form[0]!.toUpperCase() + read.post.form.slice(1);
  });
  const box = el("aside", "inspector glass", { "aria-label": "Thing" }, media, shut, el("div", "inspector-text", {}, eyebrow, title, about, post.box, el("div", "meta", {}, topic, owner, when, opens)), open);
  box.hidden = true;
  ctx.ui.append(box);

  let showing: Shown | null = null;
  /** Shown for a search result alone: nothing is being read, so the inspector closes itself. */
  let alone = false;

  const hide = (): void => {
    showing = null;
    alone = false;
    box.hidden = true;
    media.replaceChildren();
    post.show(null);
  };
  const show = (thing: Shown, byItself: boolean): void => {
    const same = showing?.id === thing.id && showing.thumb === thing.thumb;
    showing = thing;
    alone = byItself;
    eyebrow.textContent = kindWord(thing);
    if (!same) media.replaceChildren(picture(thing, 36));
    title.textContent = thing.title;
    about.textContent = thing.about;
    if (thing.kind !== "post" || !same) about.hidden = !thing.about;
    post.show(thing.kind === "post" ? thing.id : null);
    open.hidden = thing.kind === "post";
    box.classList.toggle("reads-post", thing.kind === "post");
    topic.textContent = thing.topic ? `#${thing.topic}` : "";
    topic.hidden = !thing.topic;
    ownerName.textContent = thing.owner;
    owner.hidden = !thing.owner;
    when.dateTime = thing.updatedAt;
    when.textContent = ago(thing.updatedAt);
    when.hidden = !when.textContent;
    opens.textContent = thing.opens === 1 ? "1 open" : `${thing.opens} opens`;
    opens.hidden = !(thing.opens > 0);
    box.hidden = false;
    box.scrollTop = 0;
  };
  const close = (): void => {
    hide();
    ctx.use.fly?.letGo();
  };

  ctx.on("read", ({ thing }) => {
    if (!thing) { hide(); return; }
    const label = ctx.use.land?.tags().find((tag) => tag.id === thing.tag)?.label ?? thing.tag;
    show({ ...thing, topic: label }, false);
  });
  ctx.on("hit", ({ hit }) => show({ ...hit, opens: 0, topic: hit.topics[0] ?? "" }, true));

  shut.addEventListener("click", close);
  open.addEventListener("click", () => { if (showing) openThing(ctx, { id: showing.id, title: showing.title }); });
  ctx.onEscape(() => {
    if (!showing) return false;
    close();
    return true;
  });
  // Moving on lets go of a result that was only looked at. A thing being read is let go by whoever carries the view.
  ctx.frame(() => { if (alone && ctx.me.moving) hide(); });
}
