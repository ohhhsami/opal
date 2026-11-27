import { Vector3 } from "three";
import type { CanvasWithGeometry, Engine } from "./engine.ts";
import { BOARD_PAD, BOARD_ROWS, ROOM_PITCH } from "./constants.ts";
import { matrix3d, panelMatrix } from "./project.ts";

const v = new Vector3();

/**
 * Keeps each panel's element where the camera sees its slab.
 * CSS 3D path: the element is transformed there. HTML-in-Canvas path: the browser is told where the
 * element was drawn, so clicks, carets and selection land on it.
 */
export function syncPanels(engine: Engine): void {
  const canvas = engine.path === "canvas" ? (engine.canvas as CanvasWithGeometry | null) : null;
  for (const p of engine.panels.values()) {
    const shown = p.cur.opacity > 0.02;
    let transform = "";
    let m: number[] | null = null;
    if (shown) {
      if (p.atRest) {
        transform = `translate(${p.target.left}px,${p.target.top}px)`;
        m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.target.left, p.target.top, 0, 1];
      } else {
        m = panelMatrix(p.cur, p.w, p.h, engine.camera, engine.view);
        transform = m ? matrix3d(m) : "";
      }
    }
    const key = `${transform}|${p.cur.opacity.toFixed(3)}|${p.cur.dim.toFixed(3)}|${p.cur.blur.toFixed(1)}`;
    if (key === p.lastTransform) continue;
    p.lastTransform = key;

    if (canvas) {
      if (transform && m) canvas.updateElementGeometry?.(p.el, { canvasTransform: new DOMMatrix(m) });
      else canvas.clearElementGeometry?.(p.el);
      continue;
    }
    const s = p.el.style;
    if (!transform) {
      s.visibility = "hidden";
      continue;
    }
    s.visibility = "";
    s.transform = transform;
    s.opacity = String(+(p.cur.opacity * (1 - p.cur.dim * 0.55)).toFixed(3));
    s.filter = p.cur.blur > 0.1 ? `blur(${p.cur.blur.toFixed(1)}px)` : "";
    s.zIndex = String(Math.round(1000 - engine.camera.position.distanceTo(p.cur.pos) * 20));
  }
}

/**
 * Labels sit on the floor in front of each object, and fade as the camera leaves the room. A hatchling moves
 * about, so its name shows only while it is pointed at, and follows it.
 */
export function syncLabels(engine: Engine): void {
  const { w, h } = engine.view;
  const away = engine.level === "room" ? 0 : 1;
  for (const [id, el] of engine.labels) {
    const at = engine.objectAt.get(id);
    if (!at) {
      el.style.opacity = "0";
      continue;
    }
    const roams = engine.living.roamers.has(id);
    v.set(at.x, 0, at.z + (roams ? 0.42 : 0.7)).project(engine.camera);
    const x = (v.x * 0.5 + 0.5) * w;
    const y = (-v.y * 0.5 + 0.5) * h;
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,0)`;
    el.style.opacity = v.z < 1 && !away && engine.living.named(id) ? "1" : "0";
  }
  syncTip(engine);
}

/** The line of the board pointed at is spelled out beside the board, level with it. */
function syncTip(engine: Engine): void {
  const el = engine.tipEl;
  if (!el) return;
  // The line pointed at is counted through all the boards in order: find its board, and its line there.
  let row = engine.snapshot.tip;
  let i = 0;
  const boards = engine.snapshot.boards;
  while (i < boards.length - 1 && row >= boards[i]!.length) row -= boards[i++]!.length;
  const b = engine.living.life.layout.boards[i];
  if (engine.snapshot.tip < 0 || row < 0 || !b || engine.level !== "room") {
    el.style.opacity = "0";
    return;
  }
  const { w, h } = engine.view;
  // The board leans back to face the camera, so its lines run down that slope.
  const down = (BOARD_PAD + ((row + 0.5) / BOARD_ROWS) * (1 - 2 * BOARD_PAD) - 0.5) * b.h;
  v.set(b.x - b.w / 2, b.y - down * Math.cos(ROOM_PITCH), b.z + down * Math.sin(ROOM_PITCH)).project(engine.camera);
  const x = (v.x * 0.5 + 0.5) * w - 14;
  const y = (-v.y * 0.5 + 0.5) * h;
  el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-100%,-50%)`;
  el.style.opacity = "1";
}
