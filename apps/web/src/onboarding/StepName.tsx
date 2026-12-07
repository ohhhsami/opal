// The last step of setup: what Opal calls the owner, and how Opal looks (plan/48-onboarding.md). The look is
// Settings' own rows; the sheet and the orb take a pick at once, the workspace keeps it at Begin.
import { type FormEvent, useState } from "react";
import { toast } from "../state.ts";
import { Look, type Looks } from "../views/LookFields.tsx";
import type { StepProps } from "./state.ts";

export function StepName({ state, look, onLook, onFinish }: StepProps & { look: Looks; onLook: (patch: Partial<Looks>) => void; onFinish: (name: string) => Promise<void> }) {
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
      <section className="onb-look group" aria-label="Look">
        <h3 className="group-name">Look</h3>
        <Look looks={look} busy={busy} onTheme={onLook} />
      </section>
      <button type="submit" className="egg-button onb-next" data-tone="accent" disabled={!name.trim() || busy}>Begin</button>
    </form>
  );
}
