// A hatchling's terminal: a real shell on its cloud computer, live. It is also where an agent is signed in with
// the owner's own subscription: the sign-in prints a link, the owner opens it here and pastes the code back.
import { Icon } from "@egg/blocks";
import type { CloudAgent, CloudState } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import "@xterm/xterm/css/xterm.css";
import "./screen.css";
import "./terminal.css";

type Session = { what: "shell" } | { what: "sign-in" | "sign-out"; agent: CloudAgent };
type Status = "connecting" | "live" | "ended" | "asleep";
const LABEL: Record<Status, string> = { connecting: "Connecting", live: "Live", ended: "Ended. Open again", asleep: "Not connected. Try again" };
const AGENTS: { agent: CloudAgent; name: string }[] = [{ agent: "claude", name: "Claude" }, { agent: "codex", name: "ChatGPT" }];

/** Loaded when a terminal is first opened, so the main bundle does not carry it. */
const load = () => Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), import("@xterm/addon-web-links")]);

/** A design token as a colour the terminal can use. Tokens are oklch; a canvas turns any CSS colour into plain numbers. */
function colours(within: HTMLElement): (token: string) => string {
  const probe = document.createElement("span");
  within.append(probe);
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const read = (token: string): string => {
    probe.style.color = `var(${token})`;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data as unknown as [number, number, number, number];
    return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
  };
  return (token) => { const value = read(token); if (token === "--end") probe.remove(); return value; };
}

/** Egg's own colours, in the places a terminal has names for. Nothing here is grey: the dim text is tinted ink. */
function themeIn(view: HTMLElement) {
  const c = colours(view);
  const theme = {
    // The real colour of the well, not a clear one: the terminal keeps text readable against what it is told is behind it.
    background: c("--egg-surface-2"), foreground: c("--egg-ink"), cursor: c("--egg-accent"), cursorAccent: c("--egg-surface"),
    selectionBackground: c("--egg-accent-soft"), scrollbarSliderBackground: c("--egg-line-strong"), scrollbarSliderHoverBackground: c("--egg-ink-3"), scrollbarSliderActiveBackground: c("--egg-ink-3"),
    black: c("--egg-ink"), red: c("--egg-tone-red"), green: c("--egg-tone-green"), yellow: c("--egg-tone-amber"), blue: c("--egg-accent"), magenta: c("--egg-tone-violet"), cyan: c("--egg-tone-blue"), white: c("--egg-ink-2"),
    brightBlack: c("--egg-ink-3"), brightRed: c("--egg-tone-red"), brightGreen: c("--egg-tone-green"), brightYellow: c("--egg-tone-amber"), brightBlue: c("--egg-accent"), brightMagenta: c("--egg-tone-violet"), brightCyan: c("--egg-tone-blue"), brightWhite: c("--egg-ink"),
  };
  c("--end");
  return theme;
}

export function Terminal({ hatchling, machine, onEnded }: { hatchling: string; machine?: CloudState["machine"]; onEnded?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session>({ what: "shell" });
  const [attempt, setAttempt] = useState(0);
  const key = `${hatchling}:${session.what}:${"agent" in session ? session.agent : ""}:${attempt}`;
  const [seen, setSeen] = useState<{ key: string; status: Status }>({ key, status: "connecting" });
  const status = seen.key === key ? seen.status : "connecting";
  const ended = useRef(onEnded);
  ended.current = onEnded;

  useEffect(() => {
    const frame = host.current;
    if (!frame) return;
    // Each session draws into its own element, so an old one never lingers under a new one.
    const view = document.createElement("div");
    view.className = "terminal-view";
    frame.append(view);
    let over = false;
    let live = false;
    let socket: WebSocket | null = null;
    let dispose = (): void => undefined;
    const report = (next: Status) => { if (!over) setSeen({ key, status: next }); };
    void load().then(async ([xterm, fit, links]) => {
      const font = getComputedStyle(view).fontFamily;
      await Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 13px ${font}`, "Wg"))).catch(() => undefined);
      if (over) return;
      const term = new xterm.Terminal({ fontFamily: font, fontSize: 13, lineHeight: 1.3, cursorBlink: true, cursorStyle: "bar", cursorWidth: 2, scrollback: 5000, minimumContrastRatio: 4.5, theme: themeIn(view) });
      const fitter = new fit.FitAddon();
      term.loadAddon(fitter);
      // A sign-in prints a link. It opens on the owner's own computer, which is where the sign-in has to happen.
      term.loadAddon(new links.WebLinksAddon((_event, uri) => void window.open(uri, "_blank", "noopener")));
      term.open(view);
      fitter.fit();
      // The look follows the app: day and night, and the accent, can change while a terminal is open.
      const restyle = new MutationObserver(() => { term.options.theme = themeIn(view); });
      for (let el: HTMLElement | null = view; el; el = el.parentElement) restyle.observe(el, { attributes: true, attributeFilter: ["data-egg-mode", "data-egg-accent", "style", "class"] });
      const resize = new ResizeObserver(() => fitter.fit());
      resize.observe(view);
      // The terminal sizes its cells from the font it finds when it opens. If the real font arrives after
      // that, the cells are measured again, or the end of every long line would be cut off.
      const remeasure = (): void => { term.options.fontFamily = term.options.fontFamily === font ? `${font}, monospace` : font; fitter.fit(); };
      document.fonts.addEventListener("loadingdone", remeasure);
      void document.fonts.ready.then(() => { if (!over) remeasure(); });
      dispose = () => { document.fonts.removeEventListener("loadingdone", remeasure); restyle.disconnect(); resize.disconnect(); term.dispose(); };
      term.write("\x1b[2mWaking the machine. The first time takes a few minutes.\x1b[0m\r\n");

      // The daemon relays this to the cloud and adds the token. What runs is fixed there; the page only names it.
      const query = new URLSearchParams({ cols: String(term.cols), rows: String(term.rows), ...(session.what === "shell" ? {} : { do: session.what, agent: session.agent }) });
      const made = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/cloud/${encodeURIComponent(hatchling)}/shell?${query}`);
      socket = made;
      made.binaryType = "arraybuffer";
      const encoder = new TextEncoder();
      const send = (data: string | Uint8Array<ArrayBuffer>) => { if (made.readyState === WebSocket.OPEN) made.send(data); };
      made.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return term.write(new Uint8Array(event.data as ArrayBuffer));
        let frame: { type?: string; text?: string } = {};
        try { frame = JSON.parse(event.data) as typeof frame; } catch { return; }
        // The socket opens while the machine is still waking. This is the moment the program is really there.
        if (frame.type === "ready") { live = true; term.reset(); report("live"); term.focus(); send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows })); }
        if (frame.type === "error" && frame.text) term.write(`\x1b[31m${frame.text}\x1b[0m\r\n`);
      });
      made.addEventListener("close", () => {
        if (over) return;
        report(live ? "ended" : "asleep");
        if (live) ended.current?.();
      });
      term.onData((data) => send(encoder.encode(data)));
      term.onBinary((data) => send(Uint8Array.from(data, (ch) => ch.charCodeAt(0))));
      term.onResize(({ cols, rows }) => send(JSON.stringify({ type: "resize", cols, rows })));
    }).catch(() => report("asleep"));
    return () => { over = true; socket?.close(1000); dispose(); view.remove(); };
  }, [hatchling, session, attempt, key]);

  const signedIn = machine?.signedIn ?? [];
  const open = (next: Session) => { setSession(next); setAttempt((n) => n + 1); };
  return (
    <div className="terminal-pane">
      <div className="screen-bar terminal-bar">
        <span className="screen-mode" role="group">
          <button type="button" aria-pressed={session.what === "shell"} onClick={() => open({ what: "shell" })}>Shell</button>
          {AGENTS.map(({ agent, name }) => {
            const inside = signedIn.includes(agent);
            return (
              <button type="button" key={agent} data-signed={inside || undefined} aria-pressed={"agent" in session && session.agent === agent}
                aria-label={inside ? `Signed in to ${name}. Sign out` : `Sign in to ${name}`} onClick={() => open({ what: inside ? "sign-out" : "sign-in", agent })}>
                <Icon name={inside ? "check-circle" : "key"} size={13} filled={inside} />{name}
              </button>
            );
          })}
        </span>
        <button type="button" className="screen-dot" data-status={status === "ended" ? "asleep" : status} aria-label={LABEL[status]} disabled={status === "connecting" || status === "live"} onClick={() => setAttempt((n) => n + 1)} />
      </div>
      <div className="terminal-frame" ref={host} />
    </div>
  );
}
