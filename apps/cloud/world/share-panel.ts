// The Share tab: what to share, the one button that starts it or asks whoever is near to join theirs, and what this
// page has live. Also puts the walking voice beside Talk's field. A visitor who is not signed in is not shown the tab.
import { WORLD_TALK, type ShareKind } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { el } from "./parts.ts";
import { captureFor } from "./share-capture.ts";
import { cards } from "./share-cards.ts";
import { KIND_ICON, KIND_LABEL, button, field, pill, type PillState } from "./share-dom.ts";
import { gamePicker } from "./share-game.ts";
import * as join from "./share-join.ts";
import { voiceBox } from "./share-voice.ts";
import { capture, mine, onChange, signedIn, start, starting } from "./shares.ts";

type Mode = Exclude<ShareKind, "voice">;
const MODES: Mode[] = ["screen", "camera", "audio", "game"];

export function init(ctx: Ctx): void {
  join.init(ctx);
  let mode: Mode = "screen";
  /** A press is waiting on the browser's own picker. */
  let opening = false;
  let draw: (() => void) | null = null;
  let queued = false;

  /** Several things change at once: the tab is drawn once for all of them. */
  const render = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; (draw ??= build())?.(); });
  };

  /** Builds the tab the first time the panel is there to take it. Returns how to draw it again. */
  function build(): (() => void) | null {
    if (!ctx.use.panel || !ctx.use.net) return null;
    const live = cards(ctx);
    const voice = voiceBox(ctx);
    const games = gamePicker(ctx, render);

    const title = field("Title", WORLD_TALK.titleMax);
    // The four kinds, two by two at the left: each its icon over its name, in the kind's own tone.
    const modeButtons = MODES.map((kind) => {
      const b = button("tile", { icon: KIND_ICON[kind], text: KIND_LABEL[kind], press: () => { mode = kind; if (kind === "game") games.refresh(); render(); } });
      b.dataset.kind = kind;
      return b;
    });
    const modes = el("div", "tiles", { role: "group", "aria-label": "Kind" }, ...modeButtons);
    // A private world's Invite (own/multiplayer.ts) waits in the tab: it goes across the top of the kinds.
    const invite = ctx.use.panel.slot("share").querySelector<HTMLElement>(":scope > .share-invite");
    if (invite) modes.prepend(invite);
    const goWord = el("span", "", {}, "Share");
    const go = el("button", "btn-primary share-go", { type: "button" }, goWord);
    go.addEventListener("click", () => void launch());
    const cancel = button("btn-quiet", { icon: "close", label: "Cancel", press: () => join.cancel(ctx) });
    const state = pill("Idle", "idle");
    const current = el("span", "row-title");
    const status = el("div", "share-status", {}, state, current);
    const preview = el("video", "share-preview");
    preview.muted = true;
    preview.autoplay = true;
    preview.playsInline = true;

    const body = el("div", "tiles-body", {}, modes, el("div", "tiles-rest", {}, live.requests, live.group, title, games.root, el("div", "share-launch", {}, go, cancel), status, live.stack, preview));
    ctx.use.panel.slot("share").append(body);
    const talk = ctx.use.panel.slot("talk");
    (talk.querySelector(".talk-row") ?? talk).append(voice.root);

    async function launch(kind: Mode = mode, asked = true): Promise<void> {
      if (!signedIn(ctx)) return ctx.use.panel.signIn();
      if (!ctx.use.net.connected()) return ctx.toast("Offline");
      const game = games.chosen();
      if (join.waiting() || opening || starting() || (kind === "game" && !game)) return;
      if (join.mustAsk()) return join.ask(ctx, kind);
      if (kind === "game") return void start(ctx, "game", { thing: game!.id, anchor: join.near()?.id });
      // A browser opens its screen picker only from a press: after a yes that came by itself, the button is left to be pressed.
      if (kind === "screen" && !asked && !navigator.userActivation?.isActive) return;
      opening = true;
      render();
      // A voice share made while the walking voice is on takes a copy of that microphone.
      const walking = kind === "audio" ? capture(mine().find((s) => s.kind === "voice")?.id ?? "")?.getAudioTracks()[0] : null;
      const got = await captureFor(ctx, kind, walking);
      opening = false;
      const around = join.near();
      // A share inside someone's circle has no title of its own.
      if (got) start(ctx, kind, { title: around ? undefined : title.value.trim() || got.title, aspect: got.aspect, stream: got.stream, anchor: around?.id });
      render();
    }
    title.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void launch(); } });
    join.onYes((kind) => { if (kind !== "voice") { mode = kind; void launch(kind, false); } });
    ctx.on("tab", ({ tab }) => { if (tab === "share" && mode === "game") games.refresh(); });

    return () => {
      voice.render();
      const guest = !signedIn(ctx);
      body.hidden = guest;
      if (guest) return;
      live.render();

      const held = join.waiting();
      const around = join.near();
      const busy = opening || starting();
      title.hidden = !!around || mode === "game";
      games.root.hidden = mode !== "game";
      modeButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(MODES[i] === mode)));
      goWord.textContent = held ? "Waiting" : busy ? "Starting" : join.mustAsk() ? "Ask" : "Share";
      go.disabled = !!held || busy || (mode === "game" && !games.chosen());
      cancel.hidden = !held;

      const origin = mine().find((s) => s.role === "origin");
      const [word, look, what]: [string, PillState, string] =
        !ctx.use.net.connected() ? ["Offline", "offline", ""]
        : held ? ["Waiting", "starting", held.anchor.title]
        : busy ? ["Starting", "starting", ""]
        : around ? [join.member() ? "Joined" : "Join", join.member() ? "live" : "draft", around.title]
        : origin ? ["Live", "live", origin.title]
        : ["Idle", "idle", ""];
      state.textContent = word;
      state.dataset.state = look;
      current.textContent = what;
      // Nothing going on is not said, and neither is what the person's own rows below already say.
      status.hidden = look === "idle" || word === "Live";

      // The person's own outgoing picture: the screen if there is one, else the camera.
      const out = mine().sort((a, b) => Number(b.kind === "screen") - Number(a.kind === "screen")).map((s) => capture(s.id)).find((s) => s && s.getVideoTracks().length > 0) ?? null;
      if (preview.srcObject !== out) {
        preview.srcObject = out;
        if (out) void preview.play().catch(() => undefined);
      }
      preview.hidden = !out;
    };
  }

  // The panel is another part's: it is asked for its slots only once everything has come up.
  queueMicrotask(render);
  ctx.on("tab", render);
  ctx.on("net", render);
  ctx.on("meta", render);
  ctx.on("tell", (m) => { if (m.type === "ready") render(); });
  onChange(render);
  join.onChange(render);
}
