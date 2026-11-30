// What the heartbeat raised (plan/32-heartbeat.md), on home under Mission Control and in the toasts: a title,
// the line it rests on, the hatchlings it concerns, and one button. Taken, its first hatchling starts on it.
import { Icon, useEgg } from "@egg/blocks";
import type { Suggestion } from "@egg/schema";
import type { CSSProperties } from "react";
import { post } from "../api.ts";
import { setState, talkTo, toast, useStore } from "../state.ts";
import "./nudge.css";

const KIND_ICON = { do: "bell", improve: "sparkles" } as const;

/** Takes a nudge or puts it away. It goes from the screen at once; the daemon's answer is the list that stays. */
export function decideNudge(id: string, take: boolean): void {
  setState((s) => ({ nudges: s.nudges.filter((n) => n.id !== id) }));
  void post<{ nudges: Suggestion[] }>(`/api/nudges/${id}`, { take }).then((r) => setState({ nudges: r.nudges }), (e: Error) => toast(e.message));
}

/** The hatchlings a nudge concerns. Each opens its conversation. */
export function NudgeWho({ n }: { n: Suggestion }) {
  const rt = useEgg();
  return (
    <span className="nudge-who">
      {n.hatchlings.map((h) => <button type="button" key={h} className="egg-bare nudge-chip" onClick={() => talkTo(h)}>{rt.definition.hatchlings[h]?.name ?? "Hatchling"}</button>)}
    </span>
  );
}

export function NudgeMain({ n }: { n: Suggestion }) {
  return (
    <span className="nudge-main">
      <span className="nudge-title">{n.title}</span>
      {n.detail && <span className="nudge-detail">{n.detail}</span>}
    </span>
  );
}

export function NudgeTile({ style }: { style?: CSSProperties }) {
  const nudges = useStore((s) => s.nudges);
  if (!nudges.length) return null;
  return (
    <div className="home-tile focus-tile nudge-tile egg-surface" style={style}>
      <div className="home-tile-name"><span className="nudge-beat"><Icon name="heart" size={18} filled /></span><span>Heartbeat</span></div>
      <ul className="nudge-rows">
        {nudges.map((n) => (
          <li key={n.id}>
            <span className="focus-mark" data-lane={n.kind === "do" ? "ask" : "idea"}><Icon name={KIND_ICON[n.kind]} size={14} /></span>
            <span className="nudge-body">
              <NudgeMain n={n} />
              <span className="nudge-foot">
                <NudgeWho n={n} />
                <button type="button" className="egg-icon-button" aria-label="Not now" onClick={() => decideNudge(n.id, false)}><Icon name="x" size={13} /></button>
                <button type="button" className="focus-chip" data-tone="accent" onClick={() => decideNudge(n.id, true)}>{n.label}</button>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
