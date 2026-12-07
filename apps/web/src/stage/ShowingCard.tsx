// What helpers want to show on the canvas, as one card at the top of the column of what waits, above the toasts and
// the work in flight. A row opens the canvas at its card and takes it off; the canvas never opens by itself
// (plan/18-canvas-sections.md).
import { Icon } from "@egg/blocks";
import { useEffect, useRef, useState } from "react";
import { setState, useStore } from "../state.ts";
import { Face, hatchlingName } from "./Face.tsx";
import { openShowing, shown, useShowing } from "./showing.ts";
import "./showing.css";

/** A few rows, and a count for the rest (E18). Pressing the card shows them all, as a toast that cuts something opens; a press outside shuts it. */
const ROWS = 3;

export function ShowingCard() {
  const definition = useStore((s) => s.definition);
  const items = useShowing();
  const [all, setAll] = useState(false);
  const box = useRef<HTMLElement>(null);
  // A press anywhere else, or Escape, shuts it to its few rows again.
  useEffect(() => {
    if (!all) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setAll(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setAll(false); };
    addEventListener("mousedown", down, true);
    addEventListener("keydown", key);
    return () => { removeEventListener("mousedown", down, true); removeEventListener("keydown", key); };
  }, [all]);
  if (!items.length) return null;
  const more = items.length > ROWS;
  const open = all && more;
  const toggle = () => { if (more) setAll(!open); };
  return (
    <section ref={box} className="waiting-toast showing-card egg-surface" aria-label="To show on the canvas" data-cut={more || undefined} data-open={open || undefined}
      onClick={(e) => { if (!(e.target as Element).closest("button")) toggle(); }}>
      <header className="waiting-head">
        <Icon name="layout-dashboard" size={14} />
        <button type="button" className="egg-bare waiting-who" onClick={toggle}>Canvas</button>
        {more && <button type="button" className="egg-icon-button" aria-label={open ? "Show less" : "Show all"} aria-expanded={open} onClick={toggle}><Icon name={open ? "chevron-up" : "chevron-down"} size={14} /></button>}
        <button type="button" className="egg-icon-button" aria-label="Clear all" onClick={() => setState({ showing: [] })}><Icon name="x" size={14} /></button>
      </header>
      <div className="showing-rows">
        {(open ? items : items.slice(0, ROWS)).map((x) => (
          <div key={x.id} className="showing-row">
            <button type="button" className="showing-pick" onClick={() => openShowing(x.id)}>
              <Face id={x.by} size={22} />
              <span className="showing-title">{x.title || hatchlingName(definition, x.by)}</span>
              {x.drawing && <span className="showing-live" aria-label="Drawing" />}
            </button>
            <button type="button" className="egg-icon-button" aria-label="Clear" onClick={() => shown(x.id)}><Icon name="x" size={13} /></button>
          </div>
        ))}
        {more && !open && <button type="button" className="waiting-more egg-num showing-more" onClick={toggle}>+{items.length - ROWS}</button>}
      </div>
    </section>
  );
}
