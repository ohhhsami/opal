// Capture the owner's view at the turn, including state local to a mounted panel.
import { placeNames } from "@egg/schema";
import { getState, setState } from "../state.ts";
import { waitingFor, waitingOwner, type Waiting } from "../waiting.ts";
import { nameOf } from "./floor.ts";

const short = (s: string, limit: number) => {
  const words = s.replace(/\s+/g, " ").trim();
  return words.length > limit ? words.slice(0, limit - 1) + "…" : words;
};

function waitingLabel(w: Waiting): string {
  switch (w.kind) {
    case "approval": return w.approval.action + " — " + w.approval.detail;
    case "proposal": return w.proposal.title + " — " + w.proposal.why;
    case "setup": return w.setup.title;
    case "review": return w.title + " — " + w.detail;
    case "work": return w.request.title + " — " + w.detail;
    case "choice": return w.card.content.question ?? "";
    case "message": return "Send to " + w.message.name + " — " + w.message.text;
    case "nudge": return w.nudge.title + " — " + w.nudge.detail;
  }
}

// Read displayed words only from a page, record, or an explicitly designated list.
// Limit the walk even on large tables. Form drafts and iframe documents stay private.
function excerpt(root: Element | null, limit: number): string {
  if (!root) return "";
  const bounds = root.getBoundingClientRect();
  const scroll = root.closest(".hatchling-body, .sheet, .home-overview")?.getBoundingClientRect() ?? bounds;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
    if (node.matches("input, textarea, select, iframe, script, style, svg, [inert], [hidden], [aria-hidden=true], [popover], [contenteditable=true]")) return NodeFilter.FILTER_REJECT;
    return NodeFilter.FILTER_SKIP;
  });
  const range = document.createRange();
  let words = "";
  for (let i = 0, node = walker.nextNode(); node && i < 2000 && words.length < limit; node = walker.nextNode(), i++) {
    const text = node.textContent?.trim();
    if (!text || getComputedStyle(node.parentElement!).visibility !== "visible") continue;
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width && box.height && box.bottom > Math.max(0, bounds.top, scroll.top) && box.top < Math.min(innerHeight, bounds.bottom, scroll.bottom)
      && box.right > Math.max(0, bounds.left) && box.left < Math.min(innerWidth, bounds.right)) words += (words ? " · " : "") + text;
  }
  return short(words, limit);
}

export function visibleFocus(dialog?: Element | null) {
  const focus = getState().focus;
  if (!focus || !globalThis.document) return focus;
  const targets = document.querySelectorAll<HTMLElement>(`[data-egg-ref="${CSS.escape(focus.ref)}"]`);
  return [...targets].some(el => !el.closest("[inert], [hidden]") && el.checkVisibility()
    && (!dialog || dialog.contains(el) || el.closest(".side-column"))) ? focus : null;
}

export function surfaceContext(compact = false): string {
  const s = getState(), { nav } = s;
  const doc = globalThis.document;
  const dialog = [...(doc?.querySelectorAll<HTMLElement>('[role="dialog"]') ?? [])].filter(el => el.checkVisibility() && !el.closest("[inert]")).at(-1);
  const helper = nav.subject && s.definition.hatchlings[nav.subject];
  const tab = dialog?.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  const mission = doc?.querySelector(".home-overview[data-in]:not([inert])");
  const page = !nav.room && nav.page ? s.definition.pages[nav.page] : null;
  let surface: string;
  let content: Element | null | undefined;
  if (dialog || nav.overlay) {
    surface = [dialog?.ariaLabel || (helper ? nameOf(s.definition, helper.id) : nav.overlay || "Dialog"), tab].filter(Boolean).join(" / ");
    content = dialog?.querySelector("[data-opal-list]");
  } else if (nav.record) {
    surface = "Record " + nav.record + (page ? " on " + page.title : "");
    content = doc?.querySelector(".panel-record .panel-body");
  } else if (nav.stage === "open") {
    surface = "Canvas";
  } else if (page) {
    surface = page.title + " (" + page.id + ")";
    content = doc?.querySelector(`[data-panel="page:${CSS.escape(page.id)}"][data-slot="focus"] .panel-body`);
  } else if (doc?.querySelector(".pub-everyone[data-in]")) {
    surface = "Everyone";
  } else if (doc?.querySelector(".pub-mine:not([inert])")) {
    surface = "Published";
    content = doc.querySelector(".pub-mine .pub-gallery");
  } else if (nav.personal === "calendar" || nav.personal === "tasks") {
    surface = placeNames[nav.personal];
    content = doc?.querySelector(`.pw-surface[data-place="${nav.personal}"]:not([hidden]) .pw-body`);
  } else if (mission && !mission.closest("[inert]")) {
    surface = "Mission Control";
    const tasks = mission.querySelector(".helper-growth-body:not([hidden])");
    if (tasks?.ariaLabel) surface += " / " + tasks.ariaLabel;
    content = tasks ?? mission;
  } else {
    surface = "Studio";
  }
  const lines = [`Surface: ${short(surface, 140)}`];
  if (s.bell) lines.push("Open list: Waiting for you");
  const waiting = doc?.querySelectorAll<HTMLElement>(".waiting-toast");
  if (waiting?.length && !s.bell) lines.push("Waiting cards shown: " + [...waiting].map(el => short(el.ariaLabel ?? "", 72)).join(" | "));
  if (s.watching) {
    const panel = doc?.querySelector(".work-panel");
    lines.push("Open task: " + (excerpt(panel ?? null, compact ? 140 : 480) || s.watching) + " (" + short(s.watching, 60) + ")");
  }
  const focus = visibleFocus(dialog);
  if (focus) {
    lines.push(`Indicated ${focus.kind}: ${short(focus.label, 100)} (${short(focus.ref, 160)})`);
  }
  const words = excerpt(content ?? null, compact ? 240 : 1000);
  if (words) lines.push("Displayed: " + words);
  if (nav.stage === "open" && !dialog && !nav.record && s.cards.length) {
    lines.push("Canvas cards: " + short(s.cards.slice(0, 12).map(c => c.content.title || c.content.question || c.content.text || c.kind).join(" · "), compact ? 160 : 480));
  }
  return lines.join("\n");
}

function screenContext(compact: boolean): string {
  const s = getState(), doc = globalThis.document;
  const lines = [surfaceContext(compact)];
  const pending = waitingFor(s, Date.now(), true);
  const list = (label: string, entries: string[], total: number) => lines.push(`${label} (${total}): ${entries.join(" | ")}${total > entries.length ? " | …" : ""}`);
  const max = compact ? 5 : 10;
  list("Waiting for you", pending.slice(0, max).map(w => `${nameOf(s.definition, waitingOwner(w) ?? "h_first")} — ${w.kind} ${short(waitingLabel(w), compact ? 55 : 125)} (${short(w.key, 60)})`), pending.length);
  const runs = Object.values(s.work).flat().filter(w => !w.ended);
  const tasks = [...runs.map(w => ({ id: w.run, title: w.title, status: w.status })), ...s.requests.filter(r => r.status !== "working" || !runs.some(w => w.run === r.run))];
  const chips = [...(doc?.querySelectorAll<HTMLElement>(".work-chip[data-work]") ?? [])];
  if (chips.length) {
    list("Helper work shown", chips.slice(0, max).map(el => short(el.ariaLabel ?? "", compact ? 60 : 120) + " (" + short(el.dataset.work!, 60) + ")"), chips.length);
  } else list("Current helper work", tasks.slice(0, max).map(w => `${short(w.title, compact ? 45 : 100)} (${w.status}, ${short(w.id, 60)})`), tasks.length);
  return lines.join("\n");
}

/** The sheet's Talk button closes it. Keep its displayed rows for the first turn from that button. */
export function turnScreen(compact = false): string {
  const { nav } = getState();
  const current = screenContext(compact);
  if (!nav.fromScreen) return current;
  setState({ nav: { ...nav, fromScreen: undefined } });
  return current + "\nOpened this conversation from:\n" + nav.fromScreen.slice(0, compact ? 650 : 1500);
}
