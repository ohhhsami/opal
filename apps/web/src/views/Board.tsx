// Every task on one screen (plan/56-task-board.md): a column for whoever it waits on (you, Opal, a helper) and one
// for what is done. A card moves between columns as it goes. Pressing one shows each move, when, and who made it.
// Done before today, dropped and failed are hidden until asked for.
import { Icon } from "@egg/blocks";
import type { BoardTask, RequestMove } from "@egg/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { get } from "../api.ts";
import { go, useStore } from "../state.ts";
import { Face, hatchlingName } from "../stage/Face.tsx";
import { watch } from "../stage/Work.tsx";
import "./board.css";

type Column = "owner" | "opal" | "helpers" | "done";
const COLUMNS: { id: Column; label: string }[] = [{ id: "owner", label: "You" }, { id: "opal", label: "Opal" }, { id: "helpers", label: "Helpers" }, { id: "done", label: "Done" }];
type Show = { earlier: boolean; dropped: boolean; failed: boolean };

const columnOf = (t: BoardTask): Column => (t.pending === null ? "done" : t.pending === "owner" ? "owner" : t.pending === "h_first" ? "opal" : "helpers");
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const time = (at: string) => {
  const d = new Date(at);
  const clock = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return d >= startOfDay() ? clock : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}, ${clock}`;
};
const NOTE: Record<string, string> = { carried: "Put down" };
const STATUS = { working: "Working", waiting: "Waiting", open: "Open", done: "Done", dropped: "Dropped" } as const;

function moveLabel(m: RequestMove, name: (id: string) => string): string {
  switch (m.action) {
    case "asked": return "Asked";
    case "handed": return m.to ? `Handed to ${name(m.to)}` : "Handed on";
    case "answered": return "Answered";
    case "again": return "Asked again";
    case "goal": return "Made a goal";
    case "approved": return "Approved";
  }
  if (!m.status) return "";
  if (m.status === "done" || m.status === "dropped" || m.status === "working") return STATUS[m.status];
  return (m.note && (NOTE[m.note] ?? m.note)) || STATUS[m.status];
}

function stateOf(t: BoardTask): string {
  if (t.status === "done" || t.status === "dropped") return STATUS[t.status];
  if (t.questions?.some((q) => !q.optional)) return t.questions[0]!.question;
  return (t.note && (NOTE[t.note] ?? t.note)) || (t.failed ? "Failed" : STATUS[t.status]);
}

/** Every request, kept current while the board is open. A card that changes column moves there. */
function useTasks(earlier: boolean): BoardTask[] | null {
  const [tasks, setTasks] = useState<BoardTask[] | null>(null);
  const requests = useStore((s) => s.requests);
  const work = useStore((s) => s.work);
  const last = useRef<BoardTask[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 15_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void get<{ tasks: BoardTask[] }>(`/api/board?since=${encodeURIComponent(startOfDay().toISOString())}${earlier ? "&all" : ""}`).then(({ tasks: next }) => {
      if (!live) return;
      const was = new Map((last.current ?? []).map((x) => [x.id, columnOf(x)]));
      const moved = !!last.current && next.some((x) => was.has(x.id) && was.get(x.id) !== columnOf(x));
      last.current = next;
      const apply = () => flushSync(() => setTasks(next));
      if (moved && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(apply);
      else apply();
    }).catch(() => undefined), last.current ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [earlier, requests, work, tick]);
  return tasks;
}

export function Board() {
  const definition = useStore((s) => s.definition);
  const inView = useStore((s) => s.requests);
  const [show, setShow] = useState<Show>({ earlier: false, dropped: false, failed: false });
  const [open, setOpen] = useState<string | null>(null);
  const tasks = useTasks(show.earlier);
  const name = (id: string) => (id === "owner" ? "You" : hatchlingName(definition, id));
  const close = () => go({ overlay: null });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (open) setOpen(null); else close(); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);

  const today = startOfDay().toISOString();
  const all = tasks ?? [];
  const hidden = {
    earlier: all.filter((t) => t.status === "done" && t.updated < today).length,
    dropped: all.filter((t) => t.status === "dropped").length,
    failed: all.filter((t) => t.failed).length,
  };
  const shown = useMemo(() => all.filter((t) => (show.failed || !t.failed) && (show.dropped || t.status !== "dropped") && (show.earlier || t.status !== "done" || t.updated >= today)), [all, show, today]);
  const picked = all.find((t) => t.id === open);
  const toggles = ([["failed", "Failed"], ["dropped", "Dropped"], ["earlier", "Earlier"]] as const).filter(([k]) => show[k] || hidden[k] > 0 || (k === "earlier"));

  return (
    <div className="board" role="dialog" aria-label="Tasks" data-egg-panel>
      <header className="board-head">
        <h2 className="board-title">Tasks</h2>
        <span className="board-toggles" role="group" aria-label="Show">
          {toggles.map(([k, label]) => (
            <button key={k} type="button" className="board-toggle" aria-pressed={show[k]} onClick={() => setShow({ ...show, [k]: !show[k] })}>
              {label}{k !== "earlier" && <span className="egg-num">{hidden[k]}</span>}
            </button>
          ))}
        </span>
        <button type="button" className="egg-icon-button" aria-label="Close" data-keys="esc" onClick={close}><Icon name="x" size={16} /></button>
      </header>
      <div className="board-columns" data-open={picked ? true : undefined}>
        {COLUMNS.map((c) => {
          const cards = shown.filter((t) => columnOf(t) === c.id).sort((a, b) => (c.id === "done" ? b.updated.localeCompare(a.updated) : a.at.localeCompare(b.at)));
          return (
            <section key={c.id} className="board-column" data-column={c.id} aria-label={c.label}>
              <header className="board-column-head">
                {c.id === "owner" ? <Icon name="user" size={14} /> : c.id === "opal" ? <Face id="h_first" size={14} /> : c.id === "done" ? <Icon name="check" size={14} /> : <Icon name="users" size={14} />}
                <span>{c.label}</span><span className="egg-num egg-ink-3">{cards.length}</span>
              </header>
              <div className="board-cards">
                {cards.map((t) => <Card key={t.id} t={t} pressed={open === t.id} name={name} onPress={() => setOpen(open === t.id ? null : t.id)} />)}
              </div>
            </section>
          );
        })}
        {picked && <Moves t={picked} name={name} canOpen={inView.some((r) => r.id === picked.id)} onClose={() => setOpen(null)} />}
      </div>
    </div>
  );
}

function Card({ t, pressed, name, onPress }: { t: BoardTask; pressed: boolean; name: (id: string) => string; onPress: () => void }) {
  const last = t.moves.at(-1);
  const helper = t.pending && t.pending !== "owner" && t.pending !== "h_first" ? t.pending : t.pending === null && t.hatchling !== "h_first" ? t.hatchling : null;
  const state = t.failed ? "failed" : t.status;
  return (
    <button type="button" className="board-card" data-state={state} aria-pressed={pressed} onClick={onPress} style={{ viewTransitionName: `bt-${t.id.replace(/[^a-zA-Z0-9_-]/g, "-")}` }}>
      <span className="board-card-top">
        <span className="board-mark" aria-hidden>{t.status === "done" ? <Icon name="check" size={10} /> : t.status === "dropped" || t.failed ? <Icon name="x" size={10} /> : null}</span>
        <span className="board-card-title">{t.title}</span>
        {t.goal && <Icon name="target" size={12} />}
      </span>
      <span className="board-card-state">{stateOf(t)}</span>
      <span className="board-card-foot">
        {helper && <Face id={helper} size={16} />}
        {helper && <span>{name(helper)}</span>}
        {last && <span className="egg-num board-card-when">{time(last.at)}</span>}
      </span>
    </button>
  );
}

/** Each move the task made: when, what, and who made it. */
function Moves({ t, name, canOpen, onClose }: { t: BoardTask; name: (id: string) => string; canOpen: boolean; onClose: () => void }) {
  return (
    <aside className="board-moves" aria-label={t.title}>
      <header className="board-moves-head">
        <span className="board-moves-title">{t.title}</span>
        {canOpen && <button type="button" className="egg-button" onClick={() => { go({ overlay: null }); watch(t.id); }}>Open</button>}
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={onClose}><Icon name="x" size={14} /></button>
      </header>
      {t.ownerWords && <div className="board-asked">{t.ownerWords}</div>}
      <ol className="board-history">
        {t.moves.map((m, i) => (
          <li key={i} data-by={m.by === "owner" ? "owner" : m.by === "h_first" ? "opal" : "helper"}>
            <span className="egg-num egg-ink-3 board-history-when">{time(m.at)}</span>
            <span className="board-history-what">{t.failed && i === t.moves.length - 1 && m.status === "open" && !m.note ? "Failed" : moveLabel(m, name)}</span>
            <span className="board-history-who">{m.by !== "owner" && <Face id={m.by} size={14} />}{name(m.by)}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
