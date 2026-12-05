import type { GameBuild } from "@egg/schema/world";
import type { Game } from "./games-data.ts";
import { tellEgg } from "./api.ts";
import { picture } from "./inspector.ts";
import { el, icon, iconButton } from "./parts.ts";

/** The Opal mark. The page's own drawing. */
export const OPAL_MARK = '<svg viewBox="0 0 20 20" width="1em" height="1em" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 8a4.5 4.5 0 0 1 3-2.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.2"/></svg>';
export function opalMark(): HTMLSpanElement {
  const mark = el("span", "egg-mark");
  mark.innerHTML = OPAL_MARK;
  return mark;
}

// The composer stays mounted while progress changes so a refresh preserves focus and typed replies.
export function createThread(sendText: (text: string) => void, share: (game: Game) => void) {
  const lines = el("div", "games-lines", { role: "log", "aria-live": "polite" });
  const now = el("div", "games-now", { role: "status" });
  const say = el("textarea", "field games-say-field", { rows: "2", maxlength: "600", "aria-label": "Message" });
  const send = iconButton("send", "Send", { className: "btn-primary" });
  send.type = "submit";
  const form = el("form", "games-say", {}, say, send);
  const root = el("div", "games-thread", {}, lines, now, form);
  let previous = "";
  let shown = "";
  const drafts = new Map<string, string>();
  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = say.value.trim();
    if (!text || say.disabled) return;
    say.value = "";
    sendText(text);
  });
  say.addEventListener("input", () => { send.disabled = !say.value.trim(); });
  say.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    if (e.key === "Escape") { e.stopPropagation(); say.blur(); }
  });
  return {
    root, focus: () => say.focus(),
    draw(id: string, build: GameBuild | undefined, game: Game | undefined) {
      const switched = shown !== id;
      if (switched) {
        if (say.value) drafts.set(shown, say.value); else drafts.delete(shown);
        shown = id;
        say.value = drafts.get(id) ?? "";
      }
      const transcript = JSON.stringify(build?.lines ?? []);
      if (switched || transcript !== previous) {
        const atEnd = switched || lines.scrollHeight - lines.scrollTop - lines.clientHeight < 20;
        previous = transcript;
        lines.replaceChildren(...(build?.lines ?? []).map(line =>
          el("div", "games-line", { "data-who": line.who }, ...(line.who === "hatchling" ? [opalMark()] : []), el("p", "games-words", {}, line.text))));
        if (atEnd) lines.scrollTop = lines.scrollHeight;
      }
      const parts: HTMLElement[] = [];
      if (build) {
        parts.push(el("div", "games-making", {}, el("span", "pill", { "data-state": build.elapsed || build.status === "Asked" ? "starting" : "idle" }, build.status),
          ...(build.elapsed ? [el("span", "row-sub", { "aria-label": "Elapsed time" }, build.elapsed)] : [])));
        if (build.activity) parts.push(el("ol", "game-build-steps", { "aria-label": "Recent activity" },
          ...(build.previous ?? []).map(step => el("li", "", {}, step)), el("li", "", { "aria-current": "step" }, build.activity)));
        if (build.site) {
          const site = build.site;
          const open = el("button", "btn", { type: "button" }, icon("open", 16), "Open game");
          open.addEventListener("click", () => tellEgg({ type: "egg:open", id: site, title: build.title }));
          parts.push(open);
        }
      }
      if (game) {
        const go = el("button", "btn-primary", { type: "button" }, icon("share", 16), "Share");
        go.addEventListener("click", () => share(game));
        parts.push(el("div", "card games-made", {}, picture(game, 22), el("span", "row-title", {}, game.title), go));
      }
      now.replaceChildren(...parts);
      now.hidden = !parts.length;
      say.disabled = !!build && !build.lines;
      say.placeholder = build ? "Reply" : "A game about…";
      send.disabled = say.disabled || !say.value.trim();
    },
  };
}
