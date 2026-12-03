// What the heartbeat raised (plan/32-heartbeat.md), as small cards under the greeting's time line. They sit side by
// side, at most three, each in three rows: what, the line it rests on, who and the button. Each line is cut to
// one row at rest; resting the pointer on a card, reaching it with the keyboard or tapping its words opens it to
// all of them. Taken, the first hatchling it names starts on it.
import { Icon, useEgg } from "@egg/blocks";
import type { Suggestion } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { setState, talkTo, toast, useStore } from "../state.ts";
import "./nudge.css";
import { nameOf } from "../stage/floor.ts";

const KIND_ICON = { do: "bell", improve: "sparkles" } as const;

/** Takes a nudge or puts it away. It goes from the screen at once; the daemon's answer is the list that stays. */
function decide(id: string, take: boolean): void {
  setState((s) => ({ nudges: s.nudges.filter((n) => n.id !== id) }));
  void post<{ nudges: Suggestion[] }>(`/api/nudges/${id}`, { take }).then((r) => setState({ nudges: r.nudges }), (e: Error) => toast(e.message));
}

/** How long the pointer rests on a card before it opens, so passing over the row opens nothing. */
const OPEN_AFTER_MS = 160;

/** Whether a card shows all its words: the pointer rests on it, the keyboard is in it, or its words were tapped. */
function useOpen() {
  const [open, setOpen] = useState(false);
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const later = (to: boolean, ms: number) => { clearTimeout(wait.current); wait.current = setTimeout(() => setOpen(to), ms); };
  return {
    open,
    toggle: () => { clearTimeout(wait.current); setOpen((o) => !o); },
    on: {
      onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType !== "touch") later(true, OPEN_AFTER_MS); },
      onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType !== "touch") later(false, 0); },
      onFocus: (e: React.FocusEvent) => { if (e.target.matches(":focus-visible")) later(true, 0); },
      onBlur: (e: React.FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget)) later(false, 0); },
    },
  };
}

function Card({ n }: { n: Suggestion }) {
  const rt = useEgg();
  const names = n.hatchlings.map((h) => nameOf(rt.definition, h));
  const { open, toggle, on } = useOpen();
  return (
    <li className="nudge egg-surface" data-kind={n.kind} data-open={open || undefined} {...on}>
      <span className="nudge-title" onClick={toggle}><Icon name={KIND_ICON[n.kind]} size={13} /><span>{n.title}</span></span>
      <span className="nudge-detail" onClick={toggle}>{n.detail}</span>
      <span className="nudge-foot">
        <button type="button" className="egg-bare nudge-who" onClick={() => talkTo(n.hatchlings[0]!)}>{names.join(", ")}</button>
        <button type="button" className="egg-bare nudge-x" aria-label="Not now" onClick={() => decide(n.id, false)}><Icon name="x" size={12} /></button>
        <button type="button" className="egg-bare nudge-go" onClick={() => decide(n.id, true)}>{n.label}</button>
      </span>
    </li>
  );
}

export function NudgeCards() {
  const nudges = useStore((s) => s.nudges);
  if (!nudges.length) return null;
  return <ul className="nudges" aria-label="Heartbeat">{nudges.slice(0, 3).map((n) => <Card key={n.id} n={n} />)}</ul>;
}
