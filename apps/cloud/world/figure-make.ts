// Making a figure, as a conversation (plan/37-creatures.md, Making one). The person says what it should be; the page
// hands it to Egg, which asks the first hatchling and says back how it goes and what the hatchling says: its three
// ideas first. The person picks one, or says more, in the same thread. What the hatchling writes stands on Egg's
// turntable; once the person keeps it there, it is found here and worn. No model is called from here.
import type { FiguresMine } from "@egg/schema/world";
import { onEgg, tellEgg } from "./api.ts";
import { loadMine } from "./figures.ts";
import { eggMark } from "./game-thread.ts";
import { heard, newThread, saidHere, type Thread } from "./games-data.ts";
import { el, iconButton } from "./parts.ts";

/** What the first hatchling is told, besides what the person typed. The skill says the rest. */
export const FIGURE_BRIEF = [
  "This was asked from the creature picker in the world (Everyone). The owner wants a figure of their own to wear there.",
  "Load the make-a-creature skill and follow its steps with the owner. Ideas first: three, each one short line, as your reply, and write nothing until the owner has picked one.",
  "Then write it with the creature tool, for: me, in the outline look. It stands on the owner's turntable, and the owner presses Keep, which keeps it on the network and wears it.",
  "The skill has everything you need: do not read Egg's own plan or code.",
].join(" ");
export const FIGURE_FOLLOW = "This continues the figure being made from the creature picker in the world. If the owner picked an idea, write it with the creature tool (for: me, the outline look). If they asked for a change, write the whole document again with the same draft.";

/** The turn sent to Egg: the person's own words as the request, and the brief as what goes with it. */
export function figureAsk(typed: string, first: boolean): { text: string; context: string } {
  const words = typed.trim().replace(/\s+/g, " ").slice(0, 300);
  return first ? { text: `Make me a figure: ${words}`, context: FIGURE_BRIEF } : { text: words, context: FIGURE_FOLLOW };
}

/** After an ask the account's figures are read this often, for this long: Keep is pressed whenever the person likes. */
const LOOK_MS = 5000;
const LOOK_FOR_MS = 30 * 60 * 1000;

const fresh = (): Thread => newThread(`f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, {});

/**
 * The Make part of the picker. `kept` is told what the account holds each time it is read, and answers whether the
 * figure asked for has come.
 */
export function createFigureMake(opts: { toast(text: string): void; kept(got: FiguresMine): boolean }): { root: HTMLElement; focus(): void; started(): boolean } {
  let thread = fresh();
  let looking = 0;
  let until = 0;

  const lines = el("div", "games-lines picker-lines", { role: "log", "aria-live": "polite" });
  const field = el("input", "field", { type: "text", maxlength: "300", "aria-label": "What should it be", enterkeyhint: "send" });
  const send = iconButton("send", "Make", { className: "btn-primary" });
  send.type = "submit";
  const state = el("span", "pill", { "data-state": "starting" });
  const form = el("form", "picker-make", {}, field, send, state);
  const root = el("div", "picker-making", {}, lines, form);

  const busy = (): boolean => thread.state === "asked" || thread.state === "working";
  function draw(): void {
    lines.replaceChildren(...thread.lines.map((line) => {
      const words = el("p", "games-words", {}, line.text);
      return el("div", "games-line", { "data-who": line.who }, ...(line.who === "hatchling" ? [eggMark(), words] : [words]));
    }));
    lines.hidden = thread.lines.length === 0;
    lines.scrollTop = lines.scrollHeight;
    state.hidden = !busy() && thread.state !== "failed";
    state.dataset.state = thread.state === "failed" ? "offline" : "starting";
    state.textContent = thread.state === "failed" ? "Not sent" : thread.state === "asked" ? "Asked" : "Making";
    field.placeholder = thread.lines.length ? "Reply" : "What should it be";
  }

  const stop = (): void => { clearInterval(looking); looking = 0; };
  const look = (): void => {
    if (Date.now() > until) return stop();
    void loadMine(true).then((got) => {
      if (!opts.kept(got)) return;
      // It is kept and worn: this asking is over, and the next is a new one.
      stop();
      thread = fresh();
      draw();
    }, () => undefined);
  };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const typed = field.value.trim();
    if (!typed) return;
    const ask = figureAsk(typed, thread.lines.length === 0);
    thread = saidHere(thread, typed, new Date().toISOString());
    tellEgg({ type: "egg:ask", text: ask.text, context: ask.context, thread: thread.id });
    field.value = "";
    draw();
    until = Date.now() + LOOK_FOR_MS;
    if (!looking) looking = window.setInterval(look, LOOK_MS);
  });
  field.addEventListener("keydown", (e) => { if (e.key === "Escape" && field.value) { e.stopPropagation(); field.value = ""; } });

  onEgg((m) => {
    if (m.thread !== thread.id) return;
    thread = heard(thread, m);
    if (m.state === "failed" && m.error) opts.toast(m.error);
    draw();
    if (m.state === "idle") look();
  });

  draw();
  return { root, focus: () => field.focus(), started: () => thread.lines.length > 0 };
}
