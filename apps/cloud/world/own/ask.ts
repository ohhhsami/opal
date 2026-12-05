import { onEgg, tellEgg } from "../api.ts";
import { heard, newThread, saidHere } from "../games-data.ts";
import { el, icon, iconButton } from "../parts.ts";
import { progressPanel } from "./progress.ts";
import { store, subscribe } from "./store.ts";

/** The conversation stays beside the scene while Opal works on it. */
export function worldAsk(worldId: string, status: (line: string, active: boolean) => void) {
  let thread = newThread(`w-${worldId}`, {});
  const lines = el("div", "games-lines own-ask-lines", { role: "log", "aria-label": "World conversation" });
  const progress = progressPanel(status);
  const input = el("input", "", { type: "text", placeholder: "Ask Opal to edit this world…", "aria-label": "Edit this world", autocomplete: "off", maxlength: "1000", enterkeyhint: "send" });
  const send = iconButton("send", "Send", { size: 15 });
  send.type = "submit";
  const form = el("form", "search-field own-ask", {}, icon("wand", 16), input, send);
  let watchedScene = "", watchedVersion = 0;
  subscribe((what, detail) => {
    if (what !== "scene" || detail !== "read" || progress.root.hidden) return;
    if (watchedScene === store.sceneId && store.version > watchedVersion) {
      const name = store.world?.scenes.find(s => s.id === store.sceneId)?.name ?? store.sceneId;
      progress.saved(name, store.version);
    }
    watchedScene = store.sceneId;
    watchedVersion = store.version;
  });
  let lastLines = "";
  const errors = new Map<string, string>();
  let latest = "";
  function draw(): void {
    const content = JSON.stringify([thread.lines, [...errors]]);
    if (content !== lastLines) {
      const atEnd = lines.scrollHeight - lines.scrollTop - lines.clientHeight <= 4;
      lines.replaceChildren(...thread.lines.map(line => {
        const words = el("p", "games-words", {}, line.text);
        const error = errors.get(line.id);
        if (error) words.append(el("small", "own-ask-error", {}, error));
        return el("div", "games-line", { "data-who": line.who, "aria-label": line.who === "you" ? "You" : "Opal" }, words);
      }));
      lines.hidden = !thread.lines.length;
      if (atEnd) lines.scrollTop = lines.scrollHeight;
      lastLines = content;
    }
    send.disabled = !input.value.trim();
  }
  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = input.value.trim();
    const world = store.world;
    if (!text || world?.id !== worldId) return;
    const context = [
      `The owner is editing their existing world ${JSON.stringify(world.name)} (id ${world.id}).`,
      "Use the build-a-world skill and the world tool to apply requested edits directly wherever needed in this world.",
      `For location references like “here”, the owner is viewing scene ${store.sceneId}.`,
    ].join(" ");
    watchedScene = store.sceneId;
    watchedVersion = store.version;
    progress.queued();
    thread = saidHere(thread, text, new Date().toISOString());
    input.value = "";
    latest = thread.lines.findLast(line => line.who === "you")!.id;
    draw();
    lines.scrollTop = lines.scrollHeight;
    tellEgg({ type: "egg:ask", text, context, thread: thread.id, requestId: latest });
    input.focus();
  });
  input.addEventListener("input", () => { send.disabled = !input.value.trim(); });
  onEgg(m => {
    if (m.thread !== thread.id) return;
    if (m.state === "failed") {
      const id = m.requestId ?? latest;
      errors.set(id, m.error || "Couldn’t send to Opal");
      if (id === latest) progress.failed(errors.get(id)!);
      if (id === latest && !input.value) input.value = thread.lines.find(line => line.id === id)?.text ?? "";
    } else {
      if (errors.has(latest) && !m.progress) return;
      thread = heard(thread, m);
      if (m.progress) progress.update(m.progress);
      else if (m.state === "asked") progress.state("Queued for Opal", true);
      else if (m.state === "working") progress.state(m.line || "Opal is working", true);
      else if (m.state === "idle") progress.state(thread.lines.at(-1)?.who === "you" ? "Waiting for a reply" : "Finished", false);
    }
    draw();
  });
  draw();
  tellEgg({ type: "egg:watch-world", thread: thread.id });
  return { form, progress: progress.root, lines };
}
