// Chat thread, the second tile of the dock's Talk (plan/51-personality.md): a thread with one who is near, a person or one simulated.
// It opens from Chat on a Nearby row or on a person's card, and from a click on one simulated. What is said in it
// goes to that one and to nobody else: to a person through the world, which tells the two of them and keeps
// nothing; to one simulated through sims.ts. The threads are this page's own and go when it closes.
import * as THREE from "three";
import { WORLD_TALK, reactionOf, type Person } from "@egg/schema/world";
import type { Ctx, Partner, Sim } from "./ctx.ts";
import { creatureName, face, refFor } from "./creatures.ts";
import { iconSvg } from "./draw.ts";
import type { IconName } from "./icon-paths.ts";
import { el, iconButton } from "./parts.ts";
import { sayField } from "./talk.ts";

type Line = { mine: boolean; text?: string; icon?: IconName; draft?: boolean };
type Thread = Partner & { lines: Line[]; unread: boolean };
/** How many threads are open at once, and how many lines one shows. */
const THREADS = 6, LINES = 80;

export const simPartner = (sim: Sim): Partner => ({ key: `sim:${sim.id}`, name: creatureName(sim.ref), look: sim.ref, seed: sim.id, sim });
export const personPartner = (person: Person): Partner => ({ key: person.id, name: person.name, look: refFor(person.look, person.name), seed: person.name, sim: null });

export function init(ctx: Ctx): void {
  const threads = new Map<string, Thread>();
  let chosen: string | null = null;
  const spot = new THREE.Vector3();

  const chips = el("div", "chat-chips", { role: "tablist", "aria-label": "Chats" });
  const shut = iconButton("close", "Close chat", { press: () => { if (chosen) close(chosen); } });
  const head = el("div", "chat-head", {}, chips, shut);
  const log = el("div", "chat-lines", { role: "log" });
  const field = sayField("chat-field", (text) => say(text));
  const nearby = el("button", "btn", { type: "button" }, "Nearby");
  nearby.addEventListener("click", () => ctx.use.panel.show("near"));
  const none = el("div", "chat-none", {}, el("p", "empty", {}, "No thread yet"), nearby);
  const view = el("div", "chat", {}, head, log, field, none);
  // The dock is there once every part has come up.
  queueMicrotask(() => ctx.use.panel.slot("chat").append(view));

  const showing = (): boolean => view.offsetParent !== null;
  const open = (): Thread | undefined => (chosen ? threads.get(chosen) : undefined);
  /** The one simulated as it is offered now: the same figure may have been drawn again since. */
  const live = (thread: Thread): Sim | null => {
    const all = ctx.use.sims.all();
    return thread.sim && (all.includes(thread.sim) ? thread.sim : all.find((sim) => sim.id === thread.sim!.id) ?? null);
  };
  const reach = (sim: Sim): boolean => (sim.at(spot)?.distanceTo(ctx.me.pos) ?? Infinity) <= WORLD_TALK.simRadius;

  function say(text: string): boolean {
    const thread = open();
    if (!thread) return false;
    if (thread.sim) {
      const sim = live(thread);
      if (!sim || !reach(sim)) { ctx.toast("Too far"); return false; }
      thread.sim = sim;
      if (ctx.use.sims.talking() !== sim) ctx.use.sims.talk(sim);
      return ctx.use.sims.say(text);
    }
    if (ctx.use.net.send({ type: "say", text, to: thread.key })) return true;
    ctx.toast("Offline");
    return false;
  }

  const bubble = (line: Line): HTMLElement => {
    const node = el("div", "chat-line");
    if (line.mine) node.dataset.mine = "";
    const drawn = line.icon ?? (line.text ? reactionOf(line.text) : null);
    if (line.draft) {
      node.dataset.draft = "";
      node.append(el("i"), el("i"), el("i"));
    } else if (drawn) {
      node.dataset.icon = "";
      // The page's own drawing, by name: nothing anyone typed.
      node.innerHTML = iconSvg(drawn, 24);
    } else node.textContent = line.text ?? "";
    return node;
  };
  const chip = (thread: Thread): HTMLElement => {
    const on = thread.key === chosen;
    const button = el("button", "chat-chip", { type: "button", role: "tab", "aria-selected": String(on), "aria-label": thread.name }, face(thread.look, "span", thread.seed));
    if (on) button.append(el("span", "row-title", {}, thread.name));
    // Not a person: said so, once, beside the name.
    if (on && thread.sim) button.append(el("span", "pill", {}, "Simulated"));
    if (thread.unread) button.dataset.mark = "";
    button.addEventListener("click", () => { choose(thread.key); if (!ctx.narrow) field.focus(); });
    return button;
  };

  /** Whether words can reach the one a thread is with: a person who left cannot be written to. */
  function state(): void {
    const thread = open();
    if (!thread) return;
    const there = thread.sim ? true : ctx.use.net.people().has(thread.key);
    field.disabled = !there;
    const words = there ? `Say something to ${thread.name}` : "Not here";
    field.placeholder = words;
    field.setAttribute("aria-label", words);
  }
  function marks(): void {
    ctx.use.panel.mark("chat", [...threads.values()].some((thread) => thread.unread));
  }
  function render(): void {
    const thread = open();
    ctx.use.net?.focus("chat", thread?.sim ? undefined : thread?.key);
    head.hidden = log.hidden = field.hidden = !thread;
    none.hidden = !!thread;
    chips.replaceChildren(...[...threads.values()].map(chip));
    if (!thread) return;
    log.replaceChildren(...thread.lines.map(bubble));
    log.scrollTop = log.scrollHeight;
    state();
  }
  /** The open thread is in sight: what came in is read. */
  function seen(): void {
    const thread = open();
    if (!thread?.unread || !showing()) return;
    thread.unread = false;
    marks();
    render();
  }

  function choose(key: string): void {
    chosen = key;
    const thread = threads.get(key);
    if (thread && showing()) thread.unread = false;
    marks();
    render();
  }
  function add(one: Partner): Thread {
    // One more than fit: the one opened longest ago goes.
    if (threads.size >= THREADS) close([...threads.keys()].find((key) => key !== chosen)!);
    const thread: Thread = { ...one, lines: [], unread: false };
    threads.set(one.key, thread);
    return thread;
  }
  function close(key: string): void {
    const thread = threads.get(key);
    if (!thread) return;
    threads.delete(key);
    if (thread.sim) {
      ctx.use.sims.forget(thread.sim.id);
      if (ctx.use.sims.talking()?.id === thread.sim.id) ctx.use.sims.talk(null);
    }
    if (chosen === key) chosen = [...threads.keys()].pop() ?? null;
    marks();
    render();
  }
  function push(thread: Thread, line: Line): void {
    // An answer takes the place of the dots that waited for it.
    if (!line.mine && !line.draft) {
      const waiting = thread.lines.findIndex((one) => one.draft);
      if (waiting >= 0) thread.lines.splice(waiting, 1);
    }
    thread.lines.push(line);
    if (thread.lines.length > LINES) thread.lines.splice(0, thread.lines.length - LINES);
    chosen ??= thread.key;
    if (!line.mine && !line.draft && !(thread.key === chosen && showing())) thread.unread = true;
    marks();
    render();
  }

  ctx.use.chat = {
    open(one) {
      // Words to a person go through the world, which takes them only from someone signed in.
      if (!one.sim && ctx.use.net.guest()) return ctx.use.panel.signIn();
      const thread = threads.get(one.key) ?? add(one);
      Object.assign(thread, one);
      ctx.use.panel.show("chat");
      choose(one.key);
      // As a click on it would: it stops and turns to the person.
      if (one.sim && ctx.use.sims.talking() !== one.sim && reach(one.sim)) ctx.use.sims.talk(one.sim);
      if (!ctx.narrow && !field.disabled) field.focus();
    },
    unread: (key) => threads.get(key)?.unread ?? false,
    focus() {
      if (!showing() || !open() || field.disabled) return false;
      field.focus();
      field.select();
      return true;
    },
  };

  ctx.on("sim", ({ sim }) => { if (sim) ctx.use.chat.open(simPartner(sim)); });
  ctx.on("simLine", ({ sim, from, text, icon }) => {
    const thread = threads.get(`sim:${sim.id}`) ?? add(simPartner(sim));
    if (from === "you") {
      push(thread, { mine: true, text });
      // Inside Opal words are on their way; on the web a face comes at once.
      if (ctx.inEgg) push(thread, { mine: false, draft: true });
    } else push(thread, text ? { mine: false, text } : { mine: false, icon: icon ?? "unsure" });
  });
  ctx.on("tell", (told) => {
    if (told.type === "said" && told.to) {
      const mine = told.who === ctx.use.net.id();
      const key = mine ? told.to : told.who;
      const person = ctx.use.net.people().get(key);
      const thread = threads.get(key) ?? (person ? add(personPartner(person)) : null);
      if (thread) push(thread, { mine, text: told.text });
    } else if (told.type === "gone" || told.type === "person" || told.type === "people" || told.type === "ready") state();
  });
  // Shown again, by its tile or by unfolding the dock.
  ctx.on("tab", seen);
  new ResizeObserver(seen).observe(view);
  render();
}
