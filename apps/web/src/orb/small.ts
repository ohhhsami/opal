// How Chief's cursor holds itself for each thing it does. It is the orb, small (Cursor.tsx). No DOM in here: tested.
import { SHAPES, type Shape, type ShapeName } from "../wisp/shapes.ts";

/** The ball's width in px: at rest by the line, at work on something, and as a dot on the mini window. */
export const REST = 40;
export const WORK = 58;
export const DOT = 12;

/** How much of the ball the figure of an act takes, from its middle to the figure's edge. More than in the large orb, so it reads small. */
export const ICON = 0.6;

export type Held = {
  size: number;
  /** The act lit inside it, or null with none to show. */
  figure: Shape | null;
  /** Whether it speaks: it moves with its voice then. */
  talk: boolean;
  /** How hard it spins, 0 to 1. */
  work: number;
};

/** `dot` is whether it is on the small picture of another screen: a dot there, whatever it is doing. */
export function held(shape: ShapeName, dot = false): Held {
  if (dot && shape !== "rest") return { size: DOT, figure: null, talk: false, work: 0.75 };
  if (shape === "rest" || shape === "dot") return { size: REST, figure: null, talk: false, work: 0 };
  if (shape === "speak") return { size: REST, figure: null, talk: true, work: 0 };
  // A finished mark holds still. Thinking turns slowly, work fast.
  return { size: WORK, figure: SHAPES[shape], talk: false, work: shape === "done" || shape === "fail" || shape === "ask" ? 0 : shape === "think" ? 0.4 : 0.75 };
}
