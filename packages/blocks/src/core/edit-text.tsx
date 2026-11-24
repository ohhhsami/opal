// Click any text to edit it. The new text replaces that component's property.
import { useEffect, useRef } from "react";

type Props = { value: string; onCommit: (value: string) => void; className?: string; placeholder?: string; multiline?: boolean; disabled?: boolean };

export function EditText({ value, onCommit, className, placeholder, multiline, disabled }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (ref.current && document.activeElement !== ref.current && ref.current.textContent !== value) ref.current.textContent = value; }, [value]);
  if (disabled) return <span className={className}>{value}</span>;
  return (
    <span ref={ref} className={`egg-edit ${className ?? ""}`} contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false} data-placeholder={placeholder} role="textbox"
      onKeyDown={(e) => {
        if (e.key === "Enter" && !(multiline && e.shiftKey)) { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === "Escape") { e.currentTarget.textContent = value; e.currentTarget.blur(); }
        e.stopPropagation();
      }}
      onBlur={(e) => { const next = (e.currentTarget.textContent ?? "").trim(); if (next !== value) onCommit(next); }}>
      {value}
    </span>
  );
}
