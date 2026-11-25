// Teaching a routine: the hatchling's screen with the owner at the controls, and beside it the steps as they are
// noted, each in plain words. Done hands the steps to the routine's editor, where the owner looks them over.
// Esc does not close it: the keyboard belongs to the screen.
import { Icon } from "@egg/blocks";
import type { LessonStep } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Screen, type ScreenStatus } from "./Screen.tsx";

export const STEP_ICON: Record<LessonStep["act"], string> = { open: "globe", click: "pointer", fill: "type", press: "corner-down-left", select: "list", check: "check", scroll: "arrow-up-down" };
const WAIT: Record<ScreenStatus, string> = { waking: "Waking the computer", live: "", asleep: "Not answering" };

export function TeachWindow({ hatchling, routine, name, done }: { hatchling: string; routine: { id: string; name: string }; name: string; done: (steps: LessonStep[] | null) => void }) {
  const [steps, setSteps] = useState<LessonStep[]>([]);
  const [status, setStatus] = useState<ScreenStatus>("waking");
  const [busy, setBusy] = useState(false);
  const ended = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  const finish = useRef(done);
  finish.current = done;

  useEffect(() => {
    let over = false;
    void post(`/api/hatchlings/${hatchling}/routines/${routine.id}/teach`).catch((e: Error) => { ended.current = true; toast(e.message); finish.current(null); });
    const poll = setInterval(() => {
      void get<{ steps: LessonStep[] }>(`/api/hatchlings/${hatchling}/teach`).then((r) => { if (!over) setSteps(r.steps); }).catch(() => undefined);
    }, 1500);
    return () => {
      over = true;
      clearInterval(poll);
      // Closed some other way: the lesson must not stay on and hold the hatchling's runs back.
      if (!ended.current) void post(`/api/hatchlings/${hatchling}/teach/stop`).catch(() => undefined);
    };
  }, [hatchling, routine.id]);

  useEffect(() => { list.current?.lastElementChild?.scrollIntoView({ block: "nearest" }); }, [steps.length]);

  const end = (keep: boolean) => {
    setBusy(true);
    ended.current = true;
    void post<{ steps: LessonStep[] }>(`/api/hatchlings/${hatchling}/teach/stop`)
      .then((r) => finish.current(keep && r.steps.length ? r.steps : null))
      .catch((e: Error) => { toast(e.message); finish.current(null); });
  };

  return createPortal(
    <div className="computer-window teach-window" role="dialog" aria-label={`Teach ${name}`}>
      <div className="computer-window-top">
        <span className="computer-window-name">{routine.name}</span>
        <span className="egg-ink-3 computer-state">{status === "live" ? <><span className="egg-pulse" data-tone="red" />Recording</> : WAIT[status]}</span>
        <span className="rt-grow" />
        <button type="button" className="egg-button" disabled={busy} onClick={() => end(false)}>Cancel</button>
        <button type="button" className="egg-button" data-tone="accent" disabled={busy || steps.length === 0} onClick={() => end(true)}><Icon name="check" size={13} />Done</button>
      </div>
      <div className="computer-window-screen" data-status={status}>
        <Screen hatchling={hatchling} control onStatus={setStatus} />
      </div>
      <ol className="teach-steps" ref={list} aria-label="Steps">
        {steps.map((s, i) => <li key={i}><Icon name={STEP_ICON[s.act]} size={14} /><span>{s.say}</span></li>)}
        {steps.length === 0 && <li className="egg-ink-3"><Icon name="pointer" size={14} /><span>Show it</span></li>}
      </ol>
    </div>,
    document.body,
  );
}
