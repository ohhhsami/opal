// Explanations stay behind a small information button, outside the sheet's clipping.
import { useEffect, useId, useRef } from "react";

export function InfoHint({ label, text }: { label: string; text: string }) {
  const id = useId();
  const tip = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hold = () => { if (timer.current) clearTimeout(timer.current); };
  const hide = () => {
    hold();
    timer.current = setTimeout(() => { if (!button.current?.matches(":focus-visible")) tip.current?.hidePopover(); }, 120);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <span className="onb-info">
    <button ref={button} type="button" className="onb-info-button" aria-label={label} aria-describedby={id}
      popoverTarget={id}
      onPointerEnter={(e) => { if (e.pointerType !== "touch") { hold(); tip.current?.showPopover({ source: e.currentTarget }); } }}
      onPointerLeave={hide}
      onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) { hold(); tip.current?.showPopover({ source: e.currentTarget }); } }}
      onBlur={() => { hold(); tip.current?.hidePopover(); }}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6" stroke="currentColor" />
        <path d="M8 7v4" stroke="currentColor" strokeLinecap="round" />
        <circle cx="8" cy="4.5" r=".8" fill="currentColor" />
      </svg>
    </button>
    <span ref={tip} id={id} className="onb-info-tip" popover="hint" role="tooltip" onPointerEnter={hold} onPointerLeave={hide}>{text}</span>
  </span>;
}
