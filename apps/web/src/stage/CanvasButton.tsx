// The canvas button in the top bar, a plain circle like the others. While a helper wants to show something a press
// opens the canvas at the newest; the list itself is a card in the column of what waits (ShowingCard). The top bar keeps
// it only while the canvas is open or something waits (plan/18-canvas-sections.md).
import { Icon } from "@egg/blocks";
import { go, useStore } from "../state.ts";
import { openShowing, useShowing } from "./showing.ts";
import "./showing.css";

export function CanvasButton() {
  const canvas = useStore((s) => s.nav.stage === "open");
  const items = useShowing();
  const first = items[0];
  const press = () => (first && !canvas ? openShowing(first.id) : go({ stage: canvas ? "closed" : "open" }));
  return (
    <button type="button" className="egg-icon-button canvas-button" aria-label="Canvas" data-keys="⌘J" aria-pressed={canvas} onClick={press}>
      <Icon name="layout-dashboard" size={16} filled={canvas} />
    </button>
  );
}
