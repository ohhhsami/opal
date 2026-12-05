import type { WorldProgress } from "@egg/schema/own-world";
import { el, icon } from "../parts.ts";

/** Kept next to the Build / Play switch so a long edit stays visible in either mode. */
export function progressPanel(status: (line: string, active: boolean) => void) {
  const label = el("strong", "", { role: "status" });
  const clock = el("time", "own-progress-clock", { "aria-hidden": "true" });
  const head = el("summary", "", {}, icon("wand", 16), label, clock);
  const steps = el("ol", "own-progress-steps");
  const words = el("p", "own-progress-words");
  const saved = el("p", "own-progress-saved");
  saved.hidden = true;
  const root = el("details", "own-progress", {}, head, steps, words, saved);
  root.hidden = true;
  let started = 0, timer = 0, last = "";
  const tick = () => {
    const s = Math.max(0, Math.floor((Date.now() - started) / 1000));
    clock.textContent = s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  };
  function show(line: string, active: boolean, start: number, recent: string[], text: string) {
    if (root.hidden && active) root.open = true;
    root.hidden = false;
    root.toggleAttribute("data-active", active);
    if (label.textContent !== line) label.textContent = line;
    status(line, active);
    started = start;
    if (active) { tick(); if (!timer) timer = window.setInterval(tick, 1000); }
    else { clearInterval(timer); timer = 0; clock.textContent = ""; }
    const key = JSON.stringify(recent);
    if (key !== last) { steps.replaceChildren(...recent.map(step => el("li", "", {}, step))); last = key; }
    steps.hidden = recent.length === 0;
    words.hidden = !text;
    if (words.textContent !== text) words.textContent = text;
  }
  return {
    root,
    queued() { saved.hidden = true; root.open = true; show("Sending to Opal", true, Date.now(), [], ""); },
    update(p: WorldProgress) { show(p.label, ["queued", "running", "waiting", "checking", "paused"].includes(p.status), p.since, p.steps, p.words); },
    state(label: string, active: boolean) { show(label, active, started || Date.now(), [], ""); },
    saved(name: string, version: number) {
      saved.textContent = `${name} updated · v${version}`;
      saved.hidden = false;
    },
    failed(line: string) { show("Couldn’t send", false, 0, [], line); },
  };
}
