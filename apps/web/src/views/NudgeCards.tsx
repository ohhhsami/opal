// What the heartbeat raised (plan/32-heartbeat.md), as small cards under the greeting's time line. They sit side by
// side, at most three, each in three rows: what, the line it rests on, who and the button. Taken, the first
// hatchling it names starts on it.
import { Icon, useEgg } from "@egg/blocks";
import type { Suggestion } from "@egg/schema";
import { post } from "../api.ts";
import { setState, talkTo, toast, useStore } from "../state.ts";
import "./nudge.css";

const KIND_ICON = { do: "bell", improve: "sparkles" } as const;

/** Takes a nudge or puts it away. It goes from the screen at once; the daemon's answer is the list that stays. */
function decide(id: string, take: boolean): void {
  setState((s) => ({ nudges: s.nudges.filter((n) => n.id !== id) }));
  void post<{ nudges: Suggestion[] }>(`/api/nudges/${id}`, { take }).then((r) => setState({ nudges: r.nudges }), (e: Error) => toast(e.message));
}

function Card({ n }: { n: Suggestion }) {
  const rt = useEgg();
  const names = n.hatchlings.map((h) => rt.definition.hatchlings[h]?.name ?? "Hatchling");
  return (
    <li className="nudge egg-surface" data-kind={n.kind}>
      <span className="nudge-title"><Icon name={KIND_ICON[n.kind]} size={13} /><span>{n.title}</span></span>
      <span className="nudge-detail">{n.detail}</span>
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
