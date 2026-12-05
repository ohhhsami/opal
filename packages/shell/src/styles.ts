/** The shell's own CSS. Room injects it once, so the app imports nothing. */
export const shellCss = /* css */ `
.egg-room {
  --egg-room: #ffffff;
  --egg-panel: #ffffff;
  --egg-fg: #1c1c1e;
  --egg-dim: #8b8b88;
  --egg-edge: rgba(255, 255, 255, 0.95);
  --egg-line: rgba(0, 0, 0, 0.06);
  --egg-focus-w: 720px;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  isolation: isolate;
  background: var(--egg-room);
  color: var(--egg-fg);
  font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.egg-room[data-dark] {
  --egg-room: #131315;
  --egg-panel: #1f1f22;
  --egg-fg: #f2f2f0;
  --egg-dim: #8d8d92;
  --egg-edge: rgba(255, 255, 255, 0.14);
  --egg-line: rgba(255, 255, 255, 0.08);
}
.egg-canvas { position: absolute; left: 0; top: 0; display: block; outline: none; }
.egg-layer { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.egg-panel {
  position: absolute;
  left: 0;
  top: 0;
  box-sizing: border-box;
  overflow: auto;
  transform-origin: 0 0;
  border-radius: 28px;
  background: var(--egg-panel);
  color: var(--egg-fg);
  pointer-events: auto;
}
/* A panel opened over another is the only one you can touch. Without this, on the canvas path the panel
   underneath takes the clicks, and nothing on the top one works. */
.egg-room:has(.egg-panel[data-slot="peek"]) .egg-panel:not([data-slot="peek"]) { pointer-events: none; }
/* A panel at the side takes no clicks of its own. Its drawn edge runs under the focus panel, and on the canvas
   path it took the clicks meant for the focus panel's edge. The app listens on the room for a click on a side panel. */
.egg-room .egg-panel:is([data-slot="left"], [data-slot="right"], [data-slot="far-left"], [data-slot="far-right"]) { pointer-events: none; }
.egg-room[data-path="css3d"] .egg-panel {
  will-change: transform;
  backface-visibility: hidden;
  border: 1px solid var(--egg-edge);
  background: color-mix(in srgb, var(--egg-panel) 88%, transparent);
  backdrop-filter: blur(18px);
  box-shadow: 0 0 0 1px var(--egg-line);
}
.egg-room-labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.egg-room-label {
  position: absolute;
  left: 0;
  top: 0;
  font-size: 12px;
  letter-spacing: 0.01em;
  color: var(--egg-dim);
  white-space: nowrap;
  opacity: 0;
  transition: opacity 0.25s ease-out;
}
/* A line of the whiteboard, spelled out: who, what, when. */
.egg-room-tip {
  position: absolute;
  left: 0;
  top: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  max-width: 340px;
  padding: 7px 12px;
  border-radius: 12px;
  font-size: 12.5px;
  line-height: 1.3;
  background: color-mix(in srgb, var(--egg-panel) 82%, transparent);
  backdrop-filter: blur(18px) saturate(1.4);
  box-shadow: 0 0 0 0.5px var(--egg-line), 0 12px 28px -16px color-mix(in srgb, var(--egg-accent, #4466dd) 60%, transparent);
  opacity: 0;
  transition: opacity 0.16s ease-out;
}
.egg-room-tip b { font-weight: 600; white-space: nowrap; }
.egg-room-tip small { font-size: 11.5px; white-space: nowrap; color: var(--egg-dim); }

/* Flat path: no 3D. The same panels, placed by CSS, with cross-fades. */
.egg-room[data-path="flat"] .egg-panel {
  left: 50%;
  top: calc(50% + var(--egg-offset-y, 0px));
  translate: -50% -50%;
  z-index: 1;
  border: 1px solid var(--egg-edge);
  box-shadow: 0 0 0 1px var(--egg-line), 0 26px 52px -24px color-mix(in srgb, var(--egg-accent, #000) 48%, transparent);
  /* Slots set --egg-o, never opacity, so every panel fades in from this one starting style. */
  opacity: var(--egg-o, 1);
  transition: opacity 0.2s ease-out, filter 0.2s ease-out, visibility 0.2s;
  @starting-style { opacity: 0; }
}
.egg-room[data-path="flat"][data-level="room"] .egg-panel[data-slot="focus"] { top: auto; bottom: 40px; translate: -50% 0; }
.egg-room[data-path="flat"] .egg-panel[data-slot="left"] { left: calc(50% - var(--egg-focus-w) / 2 - 24px); translate: -100% -50%; --egg-o: 0.45; z-index: 0; filter: blur(14px); }
.egg-room[data-path="flat"] .egg-panel[data-slot="right"] { left: calc(50% + var(--egg-focus-w) / 2 + 24px); translate: 0 -50%; --egg-o: 0.45; z-index: 0; filter: blur(14px); }
.egg-room[data-path="flat"] .egg-panel[data-slot="far-left"] { left: calc(50% - var(--egg-focus-w) / 2 - 24px); translate: -100% -50%; --egg-o: 0; visibility: hidden; z-index: 0; filter: blur(14px); }
.egg-room[data-path="flat"] .egg-panel[data-slot="far-right"] { left: calc(50% + var(--egg-focus-w) / 2 + 24px); translate: 0 -50%; --egg-o: 0; visibility: hidden; z-index: 0; filter: blur(14px); }
.egg-room[data-path="flat"] .egg-panel[data-slot="stage"] { z-index: 0; }
.egg-room[data-path="flat"] .egg-panel[data-slot="beside"] { left: auto; right: 32px; translate: 0 -50%; z-index: 2; }
.egg-room[data-path="flat"] .egg-layer:has([data-slot="beside"]) .egg-panel[data-slot="focus"] { left: 32px; translate: 0 -50%; }
.egg-room[data-path="flat"] .egg-panel[data-slot="peek"],
.egg-room[data-path="flat"] .egg-panel[data-peek] { z-index: 3; --egg-o: 1; left: 50%; translate: -50% -50%; }
.egg-room[data-path="flat"] .egg-layer:has([data-slot="peek"], [data-peek]) .egg-panel[data-slot="focus"]:not([data-peek]) { --egg-o: 0.5; filter: blur(6px); }
.egg-room[data-path="flat"] .egg-panel[data-slot="hidden"] { --egg-o: 0; visibility: hidden; pointer-events: none; }
.egg-flat-objects {
  position: absolute;
  inset: 0 0 120px 0;
  display: flex;
  flex-wrap: wrap;
  gap: 28px;
  align-items: center;
  align-content: center;
  justify-content: center;
  transition: opacity 0.2s ease-out, visibility 0.2s;
}
.egg-room:not([data-level="room"]) .egg-flat-objects, .egg-room:not([data-level="room"]) .egg-flat-board { opacity: 0; visibility: hidden; }
/* The whiteboard without a room: the same lines, as a list. */
.egg-flat-board { position: absolute; right: 32px; top: 96px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; width: 280px; padding: 10px; border-radius: 18px; background: var(--egg-panel); box-shadow: 0 0 0 1px var(--egg-line); transition: opacity 0.2s; }
.egg-flat-board button { all: unset; display: flex; align-items: baseline; gap: 8px; min-width: 0; padding: 6px 8px; border-radius: 10px; font-size: 13px; cursor: pointer; }
.egg-flat-board button:hover, .egg-flat-board button:focus-visible { background: color-mix(in srgb, var(--egg-accent) 12%, transparent); }
.egg-flat-board b { font-weight: 600; }
.egg-flat-board span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.egg-flat-board small { flex: none; font-size: 12px; color: var(--egg-dim); white-space: nowrap; }
.egg-flat-board [data-now] span { font-weight: 600; color: var(--egg-accent); }
.egg-flat-board .egg-flat-more { padding: 6px 8px; }
.egg-flat-object {
  all: unset;
  position: relative;
  display: grid;
  justify-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 12px;
  color: var(--egg-dim);
}
.egg-flat-object:focus-visible .egg-flat-icon { outline: 2px solid var(--egg-accent); outline-offset: 3px; }
.egg-tile-glyph { display: grid; place-items: center; }
.egg-tile-glyph svg { width: 100%; height: 100%; }
.egg-flat-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: 20px;
  background: var(--egg-accent);
  color: #fff;
}
.egg-flat-object[data-kind="egg"] .egg-flat-icon { width: 80px; height: 80px; border-radius: 50%; background: var(--egg-panel); color: var(--egg-accent); box-shadow: 0 0 0 1px var(--egg-line); }
.egg-flat-object[data-kind="hatchling"] .egg-flat-icon { border-radius: 50%; background: var(--egg-panel); color: var(--egg-accent); box-shadow: 0 0 0 1px var(--egg-line); }
.egg-flat-object[data-busy] .egg-flat-icon { animation: egg-busy 1.6s ease-in-out infinite; }
.egg-flat-growth-arrow { position: absolute; right: -2px; top: -2px; width: 12px; height: 15px; background: linear-gradient(90deg, var(--egg-accent) 50%, color-mix(in srgb, var(--egg-accent), black 24%) 50%); clip-path: polygon(50% 0, 100% 54%, 72% 54%, 72% 100%, 28% 100%, 28% 54%, 0 54%); }
@keyframes egg-busy { 50% { opacity: 0.55; } }
@media (prefers-reduced-motion: reduce) {
  .egg-flat-object[data-busy] .egg-flat-icon { animation: none; }
}
`;
