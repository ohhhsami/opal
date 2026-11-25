// A terminal in the app: xterm.js in Egg's own colours, joined to a WebSocket. The other end is a program on a
// pseudo-terminal, on a hatchling's cloud computer or on this one. Bytes are keys one way and the screen the other;
// text frames are {"type":"ready"}, {"type":"exit","code"}, {"type":"error","text"} and, from here, a resize.
import { useEffect, useRef } from "react";
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";

export type TerminalStatus = "connecting" | "live" | "ended" | "asleep";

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

export function TerminalView({ url, session, waking, small, onStatus, onEnded, onScreen }: {
  /** Path and query of the socket on Egg's own server. The size is added from what fits. */
  url: string;
  /** Changes when a new connection should be made. */
  session: string;
  /** Shown until the program is there. */
  waking?: string;
  small?: boolean;
  onStatus?: (status: TerminalStatus, session: string) => void;
  onEnded?: () => void;
  /** The lines on the screen, a moment after they change. Only what the owner can already see. */
  onScreen?: (lines: string[]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ onStatus, onEnded, onScreen });
  live.current = { onStatus, onEnded, onScreen };

  useEffect(() => {
    const frame = host.current;
    if (!frame) return;
    // Each session draws into its own element, so an old one never lingers under a new one.
    const view = document.createElement("div");
    view.className = "terminal-view";
    frame.append(view);
    let over = false;
    let ready = false;
    let socket: WebSocket | null = null;
    let dispose = (): void => undefined;
    const report = (next: TerminalStatus) => { if (!over) live.current.onStatus?.(next, session); };
    void load().then(async ([xterm, fit, links]) => {
      const font = getComputedStyle(view).fontFamily;
      await Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 13px ${font}`, "Wg"))).catch(() => undefined);
      if (over) return;
      const term = new xterm.Terminal({ fontFamily: font, fontSize: 13, lineHeight: 1.3, cursorBlink: true, cursorStyle: "bar", cursorWidth: 2, scrollback: 5000, minimumContrastRatio: 4.5, theme: themeIn(view),
        // A link the program marks as one, such as a sign-in address shown shortened. It opens on the owner's own computer.
        linkHandler: { activate: (_event, uri) => void window.open(uri, "_blank", "noopener") } });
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
      let told = 0;
      const screen = term.onWriteParsed(() => {
        if (!live.current.onScreen) return;
        clearTimeout(told);
        told = window.setTimeout(() => {
          const buffer = term.buffer.active;
          live.current.onScreen?.(Array.from({ length: buffer.length }, (_, row) => buffer.getLine(row)?.translateToString(true) ?? ""));
        }, 150);
      });
      dispose = () => { clearTimeout(told); screen.dispose(); document.fonts.removeEventListener("loadingdone", remeasure); restyle.disconnect(); resize.disconnect(); term.dispose(); };
      if (waking) term.write(`\x1b[2m${waking}\x1b[0m\r\n`);

      const address = new URL(url, location.href);
      address.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      address.searchParams.set("cols", String(term.cols));
      address.searchParams.set("rows", String(term.rows));
      const made = new WebSocket(address);
      socket = made;
      made.binaryType = "arraybuffer";
      const encoder = new TextEncoder();
      const send = (data: string | Uint8Array<ArrayBuffer>) => { if (made.readyState === WebSocket.OPEN) made.send(data); };
      made.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return term.write(new Uint8Array(event.data as ArrayBuffer));
        let frame: { type?: string; text?: string } = {};
        try { frame = JSON.parse(event.data) as typeof frame; } catch { return; }
        // The socket opens while the machine is still waking. This is the moment the program is really there.
        if (frame.type === "ready") { ready = true; term.reset(); report("live"); term.focus(); send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows })); }
        if (frame.type === "error" && frame.text) term.write(`\x1b[31m${frame.text}\x1b[0m\r\n`);
      });
      made.addEventListener("close", () => {
        if (over) return;
        report(ready ? "ended" : "asleep");
        if (ready) live.current.onEnded?.();
      });
      term.onData((data) => send(encoder.encode(data)));
      term.onBinary((data) => send(Uint8Array.from(data, (ch) => ch.charCodeAt(0))));
      term.onResize(({ cols, rows }) => send(JSON.stringify({ type: "resize", cols, rows })));
    }).catch(() => report("asleep"));
    return () => { over = true; socket?.close(1000); dispose(); view.remove(); };
  }, [url, session]);

  return <div className="terminal-frame" data-small={small || undefined} ref={host} />;
}
