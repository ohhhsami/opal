// The owner's tools on the canvas: move, pen, marker, eraser and note, the colour to draw in, and taking a line
// back. One letter picks each tool, as on any whiteboard. With something picked, the same colours recolour it,
// and it can be copied or removed from here or with the usual keys.
import { Icon } from "@egg/blocks";
import { INK_COLOURS, type InkColour } from "@egg/schema";
import { useEffect } from "react";
import { getState, useStore } from "../state.ts";
import { clearSelection, duplicateSelection, recolour, removeSelection, select, selection, useSelection } from "./selection.ts";
import { canUndoStroke, draws, setBoard, type Tool, undoStroke, useBoard } from "./whiteboard.ts";

const TOOLS: { id: Tool; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "cursor", label: "Move", key: "v" },
  { id: "pen", icon: "pen", label: "Pen", key: "p" },
  { id: "marker", icon: "highlighter", label: "Marker", key: "m" },
  { id: "arrow", icon: "arrow-up-right", label: "Arrow", key: "l" },
  { id: "erase", icon: "eraser", label: "Eraser", key: "e" },
  { id: "note", icon: "sticky-note", label: "Note", key: "n" },
];

/** The colour each ink is drawn in. Tones follow the theme, so a line reads in light and dark alike. */
export const INK_VAR: Record<InkColour, string> = { ink: "var(--egg-ink)", blue: "var(--egg-tone-blue)", red: "var(--egg-tone-red)", green: "var(--egg-tone-green)", amber: "var(--egg-tone-amber)", violet: "var(--egg-tone-violet)" };

const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");

export function Toolbar() {
  const board = useBoard();
  const ink = useStore((s) => s.ink);
  const picked = useSelection().ids.length > 0;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey, some = selection().ids.length > 0;
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (mod && e.key.toLowerCase() === "a" && !e.shiftKey) { stop(); setBoard({ tool: "move" }); select([...getState().cards.filter((c) => c.kind !== "choice").map((c) => c.id), ...getState().ink.map((k) => k.id)]); return; }
      if (mod && e.key.toLowerCase() === "d" && some) { stop(); duplicateSelection(); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && !mod && some) { stop(); removeSelection(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Escape puts the move tool back, then lets go of what is picked, before it does anything else, such as closing the canvas.
      if (e.key === "Escape" && board.tool !== "move") { stop(); setBoard({ tool: "move" }); return; }
      if (e.key === "Escape" && some) { stop(); clearSelection(); return; }
      const tool = TOOLS.find((t) => t.key === e.key.toLowerCase());
      if (tool) { e.preventDefault(); setBoard({ tool: tool.id }); }
    };
    addEventListener("keydown", key, true);
    // Leaving the canvas puts the move tool back, so the next visit starts as expected.
    return () => removeEventListener("keydown", key, true);
  }, [board.tool]);
  useEffect(() => () => setBoard({ tool: "move" }), []);
  // Notes take the colour too, as sticky notes do.
  const drawing = draws(board.tool) || board.tool === "note" || picked;
  return (
    <div className="board-tools chrome egg-surface" role="toolbar" aria-label="Canvas tools" onPointerDown={(e) => e.stopPropagation()}>
      {TOOLS.map((t) => (
        <button type="button" key={t.id} className="board-tool" aria-label={t.label} data-tip={`${t.label}  ${t.key.toUpperCase()}`} aria-pressed={board.tool === t.id} onClick={() => setBoard({ tool: t.id })}>
          <Icon name={t.icon} size={18} filled={board.tool === t.id} />
        </button>
      ))}
      {drawing && <span className="board-sep" />}
      {drawing && INK_COLOURS.map((c) => (
        <button type="button" key={c} className="board-colour" aria-label={c[0]!.toUpperCase() + c.slice(1)} aria-pressed={board.colour === c} style={{ "--ink": INK_VAR[c] } as React.CSSProperties} onClick={() => { setBoard({ colour: c }); if (picked) recolour(c); }} />
      ))}
      <span className="board-sep" />
      {picked && <button type="button" className="board-tool" aria-label="Duplicate" data-tip="Duplicate  ⌘D" onClick={duplicateSelection}><Icon name="copy" size={17} /></button>}
      {picked && <button type="button" className="board-tool" aria-label="Delete" data-tip="Delete  ⌫" onClick={removeSelection}><Icon name="trash-2" size={17} /></button>}
      <button type="button" className="board-tool" aria-label="Undo line" data-tip="Undo line" disabled={!canUndoStroke(ink)} onClick={() => undoStroke()}><Icon name="undo-2" size={17} /></button>
    </div>
  );
}
