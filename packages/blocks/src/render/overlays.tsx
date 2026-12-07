// Blocks that keep secondary content one press away: a drawer, a dialog, a popover, and folds. At rest each is
// a button or a title, so the page stays short and nothing scrolls.
import { startTransition, useEffect, useRef, useState, ViewTransition } from "react";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import { Layer } from "../core/layer.tsx";
import { Popover as Pop } from "../core/popover.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useRevealed } from "../core/reveal.ts";
import { useSurface } from "../core/runtime.ts";

type Over = { label: string; icon?: string; child: string; size?: "small" | "medium" | "large" };

function OpenButton({ c, onOpen, open }: { c: Over & { id: string }; onOpen: () => void; open: boolean }) {
  const s = useSurface();
  return (
    <button type="button" className="egg-button egg-open-button" aria-expanded={open} onClick={onOpen}>
      {c.icon && <Icon name={c.icon} size={15} />}
      {s.editable ? <EditText value={c.label} onCommit={(label) => s.patch(c.id, { label }, "Rename a button")} /> : c.label}
    </button>
  );
}

function Overlay(kind: "drawer" | "dialog") {
  return function Block({ c }: BlockProps<Over>) {
    const s = useSurface();
    const [open, setOpen] = useState(false);
    const at = useRef<HTMLSpanElement>(null);
    const asked = useRevealed();
    useEffect(() => { if (asked?.path.includes(c.child)) setOpen(true); }, [asked?.n]);
    return (
      <span ref={at} className="egg-open">
        <OpenButton c={c} open={open} onOpen={() => setOpen(true)} />
        {open && <Layer kind={kind} title={c.label} size={c.size} from={at.current} onClose={() => setOpen(false)}>{s.render(c.child)}</Layer>}
      </span>
    );
  };
}

function Popover({ c }: BlockProps<Over>) {
  const s = useSurface();
  return (
    <Pop className="egg-pop-block" trigger={(open, isOpen) => <OpenButton c={c} open={isOpen} onOpen={open} />}>
      {() => s.render(c.child)}
    </Pop>
  );
}

/** Folds, one open at a time. The first starts open. */
function Accordion({ c }: BlockProps<{ items: { label: string; child: string }[] }>) {
  const s = useSurface();
  const [at, setAt] = useState<number | null>(0);
  const asked = useRevealed();
  useEffect(() => { const i = asked ? c.items.findIndex((t) => asked.path.includes(t.child)) : -1; if (i >= 0) setAt(i); }, [asked?.n]);
  const rename = (i: number, label: string) => s.patch(c.id, { items: c.items.map((t, j) => (j === i ? { ...t, label } : t)) }, "Rename a fold");
  const pick = (i: number) => { const next = at === i ? null : i; startTransition(() => setAt(next)); };
  return (
    <ViewTransition>
    <div className="egg-accordion">
      {c.items.map((item, i) => (
        <div key={item.child} className="egg-fold" data-open={at === i || undefined}>
          <div className="egg-fold-head">
            <button type="button" className="egg-bare egg-fold-toggle" aria-expanded={at === i} onClick={() => pick(i)}>
              <Icon name="chevron-right" size={14} />
              {!(s.editable && at === i) && <span>{item.label}</span>}
            </button>
            {s.editable && at === i && <EditText className="egg-fold-title" value={item.label} onCommit={(l) => rename(i, l)} />}
          </div>
          {at === i && <div className="egg-fold-body">{s.render(item.child)}</div>}
        </div>
      ))}
    </div>
    </ViewTransition>
  );
}

registerBlock("Drawer", Overlay("drawer"));
registerBlock("Dialog", Overlay("dialog"));
registerBlock("Popover", Popover);
registerBlock("Accordion", Accordion);
