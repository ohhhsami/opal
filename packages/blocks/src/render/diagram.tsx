// Diagrams are Mermaid, loaded only when the first diagram appears. The layout and the look are pinned here so
// a diagram drawn today looks the same after an upgrade, and a diagram's own source cannot change them.
import type { Mermaid } from "mermaid";
import { useEffect, useRef, useState } from "react";
import type { BlockProps } from "../core/registry.ts";
import { useEgg } from "../core/runtime.ts";

export const MERMAID_LAYOUT = "dagre";
export const MERMAID_LOOK = "classic";
/** Settings a diagram's own front matter or directives may not override. */
const LOCKED = ["secure", "securityLevel", "startOnLoad", "maxTextSize", "suppressErrorRendering", "maxEdges", "layout", "look", "theme", "themeVariables", "themeCSS", "darkMode", "fontFamily", "handDrawnSeed"];

let loading: Promise<Mermaid> | null = null;
const load = () => (loading ??= import("mermaid").then((m) => m.default));
let drawn = 0;

/** Mermaid cannot read oklch or var(), so each token is painted on a pixel and read back as plain sRGB. */
function palette(el: HTMLElement): (token: string, over?: string) => string {
  const probe = document.createElement("span");
  probe.hidden = true;
  el.append(probe);
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const paint = (colour: string) => { ctx.fillStyle = colour; ctx.fillRect(0, 0, 1, 1); };
  const read = (token: string, over?: string) => {
    probe.style.color = `var(${token})`;
    ctx.clearRect(0, 0, 1, 1);
    if (over) paint(over);
    paint(getComputedStyle(probe).color);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((n) => (n ?? 0).toString(16).padStart(2, "0")).join("")}`;
  };
  queueMicrotask(() => probe.remove());
  return read;
}

function themeOf(el: HTMLElement) {
  const colour = palette(el);
  const surface = colour("--egg-surface");
  const soft = colour("--egg-surface-2");
  const ink = colour("--egg-ink");
  const ink2 = colour("--egg-ink-2");
  const ink3 = colour("--egg-ink-3");
  const line = colour("--egg-line-strong", surface);
  return {
    fontFamily: getComputedStyle(el).fontFamily,
    themeVariables: {
      fontFamily: getComputedStyle(el).fontFamily, fontSize: "14px",
      background: surface, primaryColor: soft, primaryTextColor: ink, primaryBorderColor: line,
      secondaryColor: surface, secondaryTextColor: ink, secondaryBorderColor: line,
      tertiaryColor: surface, tertiaryTextColor: ink2, tertiaryBorderColor: line,
      lineColor: ink3, textColor: ink, titleColor: ink2, mainBkg: soft, nodeBorder: line, nodeTextColor: ink,
      clusterBkg: surface, clusterBorder: line, edgeLabelBackground: surface,
      noteBkgColor: soft, noteTextColor: ink, noteBorderColor: line,
      actorBkg: soft, actorBorder: line, actorTextColor: ink, actorLineColor: ink3, signalColor: ink2, signalTextColor: ink,
      labelBoxBkgColor: soft, labelBoxBorderColor: line, labelTextColor: ink, loopTextColor: ink2,
      activationBkgColor: soft, activationBorderColor: line,
    },
  };
}

async function ready(el: HTMLElement | null, dark: boolean): Promise<Mermaid> {
  const mermaid = await load();
  // Tokens are read after the load, so a theme switch in the same commit has already reached the DOM.
  const theme = el ? themeOf(el) : {};
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base", look: MERMAID_LOOK, layout: MERMAID_LAYOUT, darkMode: dark, suppressErrorRendering: true, logLevel: "fatal", secure: LOCKED, ...theme });
  return mermaid;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).trim() || "Syntax error";

/** Checks Mermaid source without drawing it. Null means it is fine; otherwise the parser's message. */
export async function parseMermaid(source: string): Promise<string | null> {
  try {
    const mermaid = loading ? await loading : await ready(null, false);
    await mermaid.parse(source);
    return null;
  } catch (e) { return messageOf(e); }
}

/**
 * Draws Mermaid source into `el` with the theme's own colours. The source is parsed first: on a syntax error
 * `el` is left empty and the message is returned. Null means it was drawn.
 */
export async function renderMermaid(source: string, el: HTMLElement, dark: boolean): Promise<string | null> {
  const turn = String(++drawn);
  el.dataset.eggDraw = turn;
  const current = () => el.dataset.eggDraw === turn;
  if (!source.trim()) { el.replaceChildren(); return null; }
  try {
    const mermaid = await ready(el, dark);
    await mermaid.parse(source);
    const { svg } = await mermaid.render(`egg-mermaid-${turn}`, source);
    if (!current()) return null;
    el.innerHTML = svg;
    const art = el.querySelector("svg");
    // The block has a fixed height: the drawing scales to fit it, whatever size Mermaid chose.
    if (art) { art.removeAttribute("style"); art.setAttribute("width", "100%"); art.setAttribute("height", "100%"); art.setAttribute("preserveAspectRatio", "xMinYMid meet"); }
    return null;
  } catch (e) {
    if (current()) el.replaceChildren();
    return messageOf(e);
  }
}

const ROWS = { small: 5, medium: 8, large: 12 } as const;

export function Diagram({ c }: BlockProps<{ mermaid: string; size?: keyof typeof ROWS }>) {
  const rt = useEgg();
  const art = useRef<HTMLDivElement>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const el = art.current;
    if (!el) return;
    let live = true;
    void renderMermaid(c.mermaid, el, rt.dark).then((error) => { if (live) setBad(error !== null); });
    return () => { live = false; };
  }, [c.mermaid, rt.dark]);
  return (
    <div className="egg-diagram" style={{ height: `calc(var(--egg-row) * ${ROWS[c.size ?? "medium"]})` }}>
      <div ref={art} className="egg-diagram-art" />
      {bad && <span className="egg-attention" role="img" aria-label="Diagram error" />}
    </div>
  );
}
