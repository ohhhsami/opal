import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useEngine } from "./context.ts";
import { wheelToReader } from "./panelWheel.ts";
import type { Slot } from "./types.ts";

/** `from`: the side a new panel comes in from, past the side panels. Read once, when the panel is new. */
export type PanelProps = { id: string; slot: Slot; width?: number; height?: number; from?: "left" | "right"; children: ReactNode };

/** HTML-in-Canvas draws only elements that opt in. Harmless everywhere else. */
const drawable = { drawable: "" };

/**
 * A real, editable DOM panel placed in the room. Width and height are CSS px; height defaults to
 * the content's. On the HTML-in-Canvas path this element is drawn onto a slab in the scene.
 */
export function Panel({ id, slot, width, height, from, children }: PanelProps) {
  const engine = useEngine();
  const ref = useRef<HTMLDivElement>(null);
  // What it is now, for when it is added: under a new id it is added again, long after it was first drawn.
  const first = useRef({ slot, width, height, from });
  first.current = { slot, width, height, from };
  const unseen = slot === "hidden" || slot === "far-left" || slot === "far-right";

  useLayoutEffect(() => {
    const el = ref.current!;
    const remove = engine.addPanel(id, el, first.current);
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.borderBoxSize?.[0];
      engine.measured(id, box ? box.inlineSize : el.offsetWidth, box ? box.blockSize : el.offsetHeight);
    });
    ro.observe(el);
    const unwheel = wheelToReader(el);
    return () => {
      unwheel();
      ro.disconnect();
      remove();
    };
  }, [engine, id]);

  useLayoutEffect(() => {
    engine.updatePanel(id, { slot, width, height, from });
  }, [engine, id, slot, width, height, from]);

  return (
    <div ref={ref} className="egg-panel" data-panel={id} data-slot={slot} inert={unseen} {...drawable}>
      {children}
    </div>
  );
}
