import type { Level } from "../types.ts";

export const FOV = 35;
export const TAN_HALF_FOV = Math.tan((FOV * Math.PI) / 360);

/** Distance from the camera of each camera-facing plane. Each is 1 texture px per screen px. */
export const D_FOCUS = 5;
export const D_PEEK = 4.2;
export const D_STAGE = 6.2;

export const SIDE_ANGLE = (26 * Math.PI) / 180;
/** Blur, in CSS px, of a panel at the side, and of the focus panel while another is opened over it. */
export const BLUR_SIDE = 14;
export const BLUR_BACK = 6;
export const SIDE_GAP = 0.28;
/** How much further along the row, in world units, a panel past the side panels is. */
export const FAR_STEP = 2.2;

export const ROOM_PITCH = (10 * Math.PI) / 180;
export const INNER_PITCH = (6 * Math.PI) / 180;

/** Motion grammar, in ms. See plan/15-spatial-shell.md. */
export const DUR = {
  enterModule: 600,
  enterPage: 480,
  back: 420,
  sibling: 350,
  jump: 230,
  peek: 200,
  slot: 300,
  fade: 200,
} as const;

/** The arrival is the bus's visit for one newcomer: in, the door, the step down, and away (engine/arrival.ts). */
export const MOMENT_MS = { arrival: 5950, growth: 1100, "first-launch": 1800 } as const;

/** The whiteboard: how many lines it holds, and its margin as a part of its height. */
export const BOARD_ROWS = 6;
export const BOARD_PAD = 0.1;
/** How many lines of `count` the board shows: all of them, or one fewer with the rest as a number. */
export const shownRows = (count: number): number => (count > BOARD_ROWS ? BOARD_ROWS - 1 : count);

export const PANEL_RADIUS = 28;
export const PANEL_MARGIN = 48;

export const DEPTH: Record<Level, number> = { room: 0, module: 1, page: 2, record: 3 };
