// The voice beside Talk's field: a microphone that walks with the person, on or off. Inside someone's circle it is not
// put into what their audience hears until its host says yes; walking out again, it is a walking voice as before.
import type { Ctx } from "./ctx.ts";
import { el } from "./parts.ts";
import { microphone } from "./share-capture.ts";
import { button, pill } from "./share-dom.ts";
import { ask, mustAsk, waiting } from "./share-join.ts";
import { giveUp, me, mine, onEnded, signedIn, starting, startVoice, stop } from "./shares.ts";

export function voiceBox(ctx: Ctx): { root: HTMLElement; render(): void } {
  /** A press is waiting on the browser for the microphone. */
  let opening = false;
  /** The voice was taken into a circle from here: when the world ends that, it walks again. */
  let joined = false;

  const turnOn = async (): Promise<void> => {
    if (!ctx.use.net.connected()) return ctx.toast("Offline");
    opening = true;
    render();
    const stream = await microphone(ctx);
    opening = false;
    if (stream) startVoice(ctx, stream);
    render();
  };
  const toggle = (): void => {
    const live = mine().find((s) => s.kind === "voice");
    if (live) return stop(ctx, live.id);
    if (starting("voice")) return giveUp("voice");
    if (!opening) void turnOn();
  };

  const mic = button("btn", { icon: "voice", label: "Voice", press: toggle });
  const state = pill("", "idle");
  const join = button("btn-quiet", { icon: "add", text: "Join", press: () => { joined = true; ask(ctx, "audio"); } });
  const root = el("div", "voice-box", {}, mic, el("span", "row-title", {}, "Voice"), state, join);

  onEnded((share, asked) => {
    if (share.kind !== "audio" || share.role !== "member" || !joined) return;
    joined = false;
    if (!asked && ctx.use.net.connected()) void turnOn();
  });
  ctx.on("tell", (m) => {
    if (m.type === "ready" || (m.type === "join:answer" && !m.yes) || (m.type === "join:cancelled" && m.who === me())) joined = false;
  });

  function render(): void {
    // Talk already shows the way in to whoever is not signed in: the row is not there for them.
    root.hidden = !signedIn(ctx);
    const live = mine().some((s) => s.kind === "voice");
    const held = waiting()?.kind === "audio";
    const word = held ? "Waiting" : live ? "Live" : opening || starting("voice") ? "Starting" : "";
    mic.setAttribute("aria-pressed", String(live));
    state.hidden = !word;
    state.textContent = word;
    state.dataset.state = word === "Live" ? "live" : "starting";
    join.hidden = !live || held || !mustAsk();
  }
  render();
  return { root, render };
}
