// Dragging a block by its handle. The nearest edge of the block under the pointer decides where it lands, and
// one line, drawn where the block will go, says so before the drop.
import type { Component } from "@egg/schema";
import type { DragEvent } from "react";
import { place, type Placement, type Side } from "./structure-place.ts";

const TYPE = "text/egg-block";
let dragging: string | null = null;
let line: HTMLDivElement | null = null;

export function startDrag(e: DragEvent, id: string) {
  dragging = id;
  e.dataTransfer.setData(TYPE, id);
  e.dataTransfer.effectAllowed = "move";
  const block = (e.currentTarget as HTMLElement).closest<HTMLElement>(".egg-block");
  if (block) e.dataTransfer.setDragImage(block, 12, 12);
  // The mouse is silent during a drag, so its first move after one means the drag is over, wherever it ended.
  document.addEventListener("dragend", () => setTimeout(() => document.addEventListener("mousemove", endDrag, { once: true })), { once: true });
}

export function endDrag() {
  dragging = null;
  line?.remove();
  line = null;
}

/** What a block looks like it covers: a small block in a full-width slot is only as wide as what it draws. */
function shape(block: Element): DOMRect {
  const body = block.querySelector(":scope > .egg-block-body") ?? block;
  return (body.children.length === 1 ? body.children[0]! : body).getBoundingClientRect();
}

/** The outer quarter of a block on each side, at most 56px, means beside. The rest means above or below. */
function sideOf(e: DragEvent, r: DOMRect): Side {
  const edge = Math.min(56, r.width / 4);
  if (e.clientX < r.left + edge) return "left";
  if (e.clientX > r.right - edge) return "right";
  return e.clientY < r.top + r.height / 2 ? "above" : "below";
}

function draw(r: DOMRect, side: Side) {
  if (!line?.isConnected) { line = document.createElement("div"); line.className = "egg-drop-line"; document.body.append(line); }
  const across = side === "above" || side === "below", gap = 7;
  Object.assign(line.style, across
    ? { left: `${r.left}px`, width: `${r.width}px`, top: `${(side === "above" ? r.top - gap : r.bottom + gap) - 1.5}px`, height: "3px" }
    : { top: `${r.top}px`, height: `${r.height}px`, left: `${(side === "left" ? r.left - gap : r.right + gap) - 1.5}px`, width: "3px" });
}

const blockEl = (id: string) => document.querySelector<HTMLElement>(`.egg-block-edit[data-egg-ref$="/block:${CSS.escape(id)}"]`);

function landing(e: DragEvent, list: Component[], target: string): { placed: Placement; side: Side } | null {
  if (!dragging || !e.dataTransfer.types.includes(TYPE)) return null;
  const side = sideOf(e, shape(e.currentTarget.parentElement!));
  const placed = place(list, dragging, target, side);
  return placed && { placed, side };
}

/** Over a block: shows where the dragged one would land. The innermost block under the pointer answers. */
export function overBlock(e: DragEvent, list: Component[], target: string) {
  if (!dragging) return;
  e.stopPropagation();
  const found = landing(e, list, target);
  if (!found) { line?.remove(); line = null; return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  const el = blockEl(found.placed.along);
  if (el) draw(shape(el), found.side);
}

export function dropOnBlock(e: DragEvent, list: Component[], target: string): Component[] | null {
  if (!dragging) return null;
  e.stopPropagation();
  e.preventDefault();
  const found = landing(e, list, target);
  endDrag();
  return found?.placed.list ?? null;
}
