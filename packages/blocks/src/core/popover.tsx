// A small anchored popover. It renders inside the panel, never in a portal, so it stays part of the same
// surface wherever the panel sits in the room.
import { type ReactNode, useEffect, useRef, useState } from "react";

type Props = { trigger: (open: () => void, isOpen: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end"; className?: string; onClose?: () => void; openAtStart?: boolean };

export function Popover({ trigger, children, align = "start", className, onClose, openAtStart = false }: Props) {
  const [open, setOpen] = useState(openAtStart);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const close = () => { setOpen(false); onClose?.(); };
  useEffect(() => {
    if (!open) return;
    const box = ref.current?.getBoundingClientRect();
    const panel = ref.current?.closest("[data-egg-panel]")?.getBoundingClientRect();
    if (box && panel) setUp(panel.bottom - box.bottom < 220 && box.top - panel.top > 220);
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key, true); };
  }, [open]);
  return (
    <span className="egg-pop" ref={ref}>
      {trigger(() => setOpen(true), open)}
      {open && <div className={`egg-pop-body ${className ?? ""}`} data-align={align} data-up={up || undefined} role="dialog">{children(close)}</div>}
    </span>
  );
}

export function Menu({ items, onPick }: { items: ({ id: string; label: string; icon?: ReactNode; tone?: "danger" } | null)[]; onPick: (id: string) => void }) {
  return (
    <div className="egg-menu" role="menu">
      {items.map((item, i) => item === null ? <div key={i} className="egg-menu-gap" /> : (
        <button key={item.id} type="button" role="menuitem" className="egg-menu-item" data-tone={item.tone} onClick={() => onPick(item.id)}>{item.icon}<span>{item.label}</span></button>
      ))}
    </div>
  );
}
