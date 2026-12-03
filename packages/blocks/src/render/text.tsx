// Text blocks: the user's own writing. Content looks like content; every text is edited where it stands.
import { useEffect, useRef, useState } from "react";
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import type { BlockProps } from "../core/registry.ts";
import { useRevealed } from "../core/reveal.ts";
import { useSurface } from "../core/runtime.ts";

export function Heading({ c }: BlockProps<{ text: string; level?: "1" | "2" | "3" }>) {
  const s = useSurface();
  const level = c.level ?? "2";
  return (
    <div className="egg-heading" role="heading" aria-level={Number(level) + 1} data-level={level}>
      <EditText value={c.text} disabled={!s.editable} onCommit={(text) => s.patch(c.id, { text }, "Edit")} />
    </div>
  );
}

export function Quote({ c }: BlockProps<{ text: string }>) {
  const s = useSurface();
  return (
    <blockquote className="egg-quote">
      <EditText className="egg-edit-block" multiline value={c.text} disabled={!s.editable} onCommit={(text) => s.patch(c.id, { text }, "Edit")} />
    </blockquote>
  );
}

export function Callout({ c }: BlockProps<{ text: string; tone?: "neutral" | "info" | "good" | "warn" | "bad" }>) {
  const s = useSurface();
  return (
    <div className="egg-callout" data-tone={c.tone ?? "neutral"}>
      <EditText className="egg-edit-block" value={c.text} disabled={!s.editable} onCommit={(text) => s.patch(c.id, { text }, "Edit")} />
    </div>
  );
}

export function Divider() {
  return <div className="egg-divider" role="separator" />;
}

export function Toggle({ c }: BlockProps<{ title: string; child: string; open?: boolean }>) {
  const s = useSurface();
  const [open, setOpen] = useState(c.open === true);
  const asked = useRevealed();
  useEffect(() => { if (asked?.path.includes(c.child)) setOpen(true); }, [asked?.n]);
  return (
    <div className="egg-toggle">
      <div className="egg-toggle-head">
        <button type="button" className="egg-icon-button" aria-expanded={open} aria-label={c.title} onClick={() => setOpen(!open)}>
          <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
        </button>
        {s.editable
          ? <EditText className="egg-toggle-title" value={c.title} onCommit={(title) => s.patch(c.id, { title }, "Edit")} />
          : <button type="button" className="egg-bare egg-toggle-title" onClick={() => setOpen(!open)}>{c.title}</button>}
      </div>
      {open && <div className="egg-toggle-body">{s.render(c.child)}</div>}
    </div>
  );
}

const MAX_CODE_LINES = 11;

export function Code({ c }: BlockProps<{ code: string; language?: string }>) {
  const s = useSurface();
  const [draft, setDraft] = useState(c.code);
  const [seen, setSeen] = useState(c.code);
  if (seen !== c.code) { setSeen(c.code); setDraft(c.code); }
  const language = c.language && c.language !== "text" ? <span className="egg-code-lang">{c.language}</span> : null;
  if (!s.editable) return <div className="egg-code">{language}<pre className="egg-code-text">{c.code}</pre></div>;
  return (
    <div className="egg-code">
      {language}
      <textarea className="egg-code-text" value={draft} rows={Math.min(MAX_CODE_LINES, draft.split("\n").length)} maxLength={8000} spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={c.language ?? "code"}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== c.code) s.patch(c.id, { code: draft }, "Edit"); }}
        onKeyDown={(e) => {
          e.stopPropagation();
          const el = e.currentTarget;
          if (e.key === "Escape") { setDraft(c.code); el.blur(); }
          if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); el.setRangeText("  ", el.selectionStart, el.selectionEnd, "end"); setDraft(el.value); }
        }} />
    </div>
  );
}

type Item = { text: string; done?: boolean };
type Row = Item & { key: number };
type List = { rows: Row[]; seq: number };

/** An empty list still shows one line to write on. It is saved once it has text. */
const load = (items: Item[]): List => (items.length ? { rows: items.map((item, key) => ({ ...item, key })), seq: items.length } : { rows: [{ text: "", key: 0 }], seq: 1 });
const saved = (rows: Row[]): Item[] => rows.filter((r) => r.text).map(({ text, done }) => (done === undefined ? { text } : { text, done }));
const same = (rows: Row[], items: Item[]) => JSON.stringify(saved(rows)) === JSON.stringify(items);

function ItemText({ value, onText, onEnter, onRemove }: { value: string; onText: (text: string) => void; onEnter: (text: string) => void; onRemove: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { const el = ref.current; if (el && document.activeElement !== el && el.textContent !== value) el.textContent = value; }, [value]);
  return (
    <span ref={ref} className="egg-edit egg-item-text" contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false} role="textbox"
      onKeyDown={(e) => {
        e.stopPropagation();
        const text = e.currentTarget.textContent ?? "";
        if (e.key === "Enter") { e.preventDefault(); onEnter(text.trim()); }
        else if (e.key === "Backspace" && text === "") { e.preventDefault(); onRemove(); }
        else if (e.key === "Escape") { e.currentTarget.textContent = value; e.currentTarget.blur(); }
      }}
      onBlur={(e) => { const text = (e.currentTarget.textContent ?? "").trim(); if (text !== value) onText(text); }}>
      {value}
    </span>
  );
}

function Items({ c, todo, max }: BlockProps<{ items: Item[]; style?: "bullet" | "number" }> & { todo: boolean; max: number }) {
  const s = useSurface();
  const [list, setList] = useState(() => load(c.items));
  const [seen, setSeen] = useState(c.items);
  if (seen !== c.items) { setSeen(c.items); if (!same(list.rows, c.items)) setList(load(c.items)); }
  // Handlers read the latest rows here: a row removed while it had focus still fires a late blur.
  const live = useRef(list);
  const sent = useRef("");
  const focus = useRef<number | null>(null);
  const root = useRef<HTMLOListElement & HTMLUListElement>(null);
  useEffect(() => { live.current = list; }, [list]);
  useEffect(() => { sent.current = JSON.stringify(c.items); }, [c.items]);
  useEffect(() => {
    if (focus.current === null) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-key="${focus.current}"] [role="textbox"]`);
    focus.current = null;
    if (!el) return;
    el.focus();
    getSelection()?.selectAllChildren(el);
    getSelection()?.collapseToEnd();
  });
  const apply = (change: (rows: Row[]) => Row[], seq = live.current.seq) => {
    const next = { rows: change(live.current.rows), seq };
    live.current = next;
    setList(next);
    const items = saved(next.rows);
    const out = JSON.stringify(items);
    if (out !== sent.current) { sent.current = out; s.patch(c.id, { items }, "Edit"); }
  };
  const setText = (key: number, text: string) => apply((rows) => rows.map((r) => (r.key === key ? { ...r, text } : r)));
  const addBelow = (key: number, text: string) => {
    const { rows, seq } = live.current;
    if (rows.length >= max || !rows.some((r) => r.key === key)) return setText(key, text);
    focus.current = seq;
    apply((now) => now.flatMap((r) => (r.key === key ? [{ ...r, text }, { text: "", key: seq }] : [r])), seq + 1);
  };
  const remove = (key: number) => {
    const { rows } = live.current;
    const at = rows.findIndex((r) => r.key === key);
    if (at < 0 || rows.length < 2) return;
    focus.current = rows[at ? at - 1 : 1]!.key;
    apply((now) => now.filter((r) => r.key !== key));
  };
  const Tag = c.style === "number" ? "ol" : "ul";
  return (
    <Tag ref={root} className="egg-items">
      {(s.editable ? list.rows : list.rows.filter((r) => r.text)).map((row, i) => (
        <li key={row.key} data-key={row.key} className="egg-item" data-done={(todo && row.done) || undefined}>
          {todo
            ? <button type="button" role="checkbox" aria-checked={!!row.done} aria-label={row.text} className="egg-bare egg-check-rest" data-on={row.done || undefined} disabled={!s.editable}
                onClick={() => apply((rows) => rows.map((r) => (r.key === row.key ? { ...r, done: !r.done } : r)))}>
                {row.done && <Icon name="check" size={11} />}
              </button>
            : <span className="egg-item-mark egg-num" aria-hidden>{c.style === "number" ? `${i + 1}.` : "•"}</span>}
          {s.editable
            ? <ItemText value={row.text} onText={(text) => setText(row.key, text)} onEnter={(text) => addBelow(row.key, text)} onRemove={() => remove(row.key)} />
            : <span className="egg-item-text">{row.text}</span>}
        </li>
      ))}
    </Tag>
  );
}

export function BulletList({ c }: BlockProps<{ items: Item[]; style?: "bullet" | "number" }>) {
  return <Items c={c} todo={false} max={30} />;
}

export function Todo({ c }: BlockProps<{ items: Item[] }>) {
  return <Items c={c} todo max={20} />;
}
