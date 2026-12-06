// The last step of setup: what Opal calls the owner (plan/48-onboarding.md). One field, one button.
import { type FormEvent, useState } from "react";
import { toast } from "../state.ts";
import type { StepProps } from "./state.ts";

export function StepName({ state, onFinish }: StepProps & { onFinish: (name: string) => Promise<void> }) {
  const [name, setName] = useState(state.name ?? "");
  const [busy, setBusy] = useState(false);
  const begin = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    void onFinish(name.trim()).catch((err: Error) => { setBusy(false); toast(err.message); });
  };
  return (
    <form className="onb-name" onSubmit={begin}>
      <input className="well" autoFocus maxLength={40} autoComplete="given-name" spellCheck={false} aria-label="What Opal calls you" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="egg-button onb-next" data-tone="accent" disabled={!name.trim() || busy}>Begin</button>
    </form>
  );
}
