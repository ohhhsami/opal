import type { RunEvent } from "@egg/schema";

export type GameActivity = { previous: string[]; current: string };

/** Keep just the visible actions. Thinking and reply events contribute a label, never the model's raw text. */
export function recordGameActivity(activity: GameActivity, event: RunEvent): void {
  let label: string;
  switch (event.type) {
    case "tool_start":
      label = event.hint?.path ? `Preparing ${event.hint.path}` : "Preparing an action";
      break;
    case "tool_use": label = event.label; break;
    case "thinking_delta": label = "Thinking"; break;
    case "text_delta": label = "Writing a reply"; break;
    default: return;
  }
  recordGameStep(activity, label);
}

export function recordGameStep(activity: GameActivity, step: string): void {
  const label = step.slice(0, 120);
  if (!label || label === activity.current) return;
  if (activity.current) activity.previous = [...activity.previous, activity.current].slice(-2);
  activity.current = label;
}
