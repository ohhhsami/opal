// The owner's tools on the canvas, in a column at its edge, one letter each. Beside the column, the look of the
// next thing the tool makes: its colour, and what else that tool has. That look is remembered on this device,
// and changing what is picked never changes it. The keys for a picked set live here too.
import { Icon } from "@egg/blocks";
import { useEffect } from "react";
import { getState, useStore } from "../state.ts";
import { Colours, Dashes, Fills, Forms, Heads, Sizes, Stickers, Widths } from "./BoardControls.tsx";
import { duplicateSelection, groupSelection, removeSelection, restack, select, selection, stepOut } from "./selection.ts";
import { canUndoStroke, setBoard, type Tool, undoStroke, useBoard } from "./whiteboard.ts";

const TOOLS: { id: Tool; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "cursor", label: "Move", key: "v" },
  { id: "pen", icon: "pen", label: "Pen", key: "p" },
  { id: "marker", icon: "highlighter", label: "Highlighter", key: "h" },
  { id: "arrow", icon: "arrow-up-right", label: "Arrow", key: "l" },
  { id: "erase", icon: "eraser", label: "Eraser", key: "e" },
  { id: "note", icon: "sticky-note", label: "Note", key: "n" },
  { id: "text", icon: "type", label: "Text", key: "t" },
  { id: "shape", icon: "square", label: "Shape", key: "r" },
  { id: "section", icon: "layout-dashboard", label: "Section", key: "f" },
  { id: "table", icon: "table", label: "Table", key: "g" },
  { id: "badge", icon: "circle-dot", label: "Badge", key: "b" },
  { id: "sticker", icon: "star", label: "Sticker", key: "k" },
];

const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

/** The look of what the tool makes next. Moving and erasing make nothing, so they have none. */
function NextLook() {
  const { tool, colour, style } = useBoard();
  if (tool === "move" || tool === "erase") return null;
  return (
    <div className="board-next chrome egg-surface" onPointerDown={(e) => e.stopPropagation()}>
      <Colours value={colour} onPick={(c) => setBoard({ colour: c })} />
      {(tool === "pen" || tool === "arrow") && <Widths value={style.width} onPick={(width) => setBoard({ style: { width } })} />}
      {(tool === "pen" || tool === "arrow") && <Dashes value={style.dash} onPick={(dash) => setBoard({ style: { dash } })} />}
      {tool === "arrow" && <Heads value={style.heads} onPick={(heads) => setBoard({ style: { heads } })} />}
      {(tool === "text" || tool === "shape") && <Sizes value={style.size} onPick={(size) => { if (size !== "auto") setBoard({ style: { size } }); }} />}
      {tool === "shape" && <Forms value={style.shape} onPick={(shape) => setBoard({ style: { shape } })} />}
      {tool === "shape" && <Fills value={style.fill} onPick={(fill) => setBoard({ style: { fill } })} />}
      {tool === "shape" && <Dashes value={style.stroke} onPick={(stroke) => setBoard({ style: { stroke } })} />}
      {tool === "sticker" && <Stickers value={style.icon} onPick={(icon) => setBoard({ style: { icon } })} />}
    </div>
  );
}

export function Toolbar() {
  const board = useBoard();
  const ink = useStore((s) => s.ink);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.fullscreenElement || typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey, some = selection().ids.length > 0, k = e.key.toLowerCase();
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (mod && k === "a" && !e.shiftKey) { stop(); setBoard({ tool: "move" }); const s = getState(); select([...s.cards.filter((c) => c.kind !== "choice").map((c) => c.id), ...s.ink.map((x) => x.id), ...s.items.map((i) => i.id)]); return; }
      if (mod && k === "d" && some) { stop(); duplicateSelection(); return; }
      if (mod && k === "g" && some) { stop(); groupSelection(!e.shiftKey); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && !mod && some) { stop(); removeSelection(); return; }
      if ("[]{}".includes(e.key) && e.key.length === 1 && some) { stop(); restack(e.key === "]" || e.key === "}"); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Escape puts the move tool back, then comes out of a group, then lets go of what is picked, before it does anything else, such as closing the canvas.
      if (e.key === "Escape" && board.tool !== "move") { stop(); setBoard({ tool: "move" }); return; }
      if (e.key === "Escape" && (some || selection().inside)) { stop(); stepOut(); return; }
      const tool = TOOLS.find((t) => t.key === k);
      if (tool) { e.preventDefault(); setBoard({ tool: tool.id }); }
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [board.tool]);
  // Leaving the canvas puts the move tool back, so the next visit starts as expected.
  useEffect(() => () => setBoard({ tool: "move" }), []);
  return (
    <div className="board-tools chrome egg-surface" role="toolbar" aria-label="Canvas tools" data-tip-side="right" onPointerDown={(e) => e.stopPropagation()}>
      {TOOLS.map((t, i) => (
        <span key={t.id} className="board-slot">
          {i === 6 && <span className="board-sep" />}
          <button type="button" className="board-tool" aria-label={t.label} data-tip={`${t.label}  ${t.key.toUpperCase()}`} aria-pressed={board.tool === t.id} onClick={() => setBoard({ tool: t.id })}>
            <Icon name={t.icon} size={18} filled={board.tool === t.id} />
          </button>
        </span>
      ))}
      <span className="board-sep" />
      <button type="button" className="board-tool" aria-label="Undo line" data-tip="Undo line" disabled={!canUndoStroke(ink)} onClick={() => undoStroke()}><Icon name="undo-2" size={17} /></button>
      <NextLook />
    </div>
  );
}
