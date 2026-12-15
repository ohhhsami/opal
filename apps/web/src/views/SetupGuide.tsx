import type { SetupTarget } from "@egg/schema";
import { throughPrivateLink } from "../LinkBar.tsx";
import { setState } from "../state.ts";
import { openSetup } from "./open-setup.ts";

export function SetupSteps({ steps }: { steps: string[] }) {
  return <details><summary>Setup guide</summary><ol>{steps.map(step => <li key={step}>{step}</li>)}</ol></details>;
}

export function SetupButton({ target, accent, disabled }: { target: SetupTarget; accent?: boolean; disabled?: boolean }) {
  if (throughPrivateLink) return null;
  return <button type="button" className="egg-button" data-tone={accent ? "accent" : undefined} disabled={disabled}
    onClick={() => { setState({ bell: false }); openSetup(target); }}>
    {target.kind === "app" ? "Open Apps" : "Open Settings"}
  </button>;
}
