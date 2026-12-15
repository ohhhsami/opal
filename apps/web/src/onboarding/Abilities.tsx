// Who does what: the model step's second face, after its first Next (plan/48-onboarding.md). A row per role, its
// choices beside it. The OpenAI key is added on the first face.
import { cloudChoice } from "../cloud-model.ts";
import type { Status } from "../App.tsx";
import { type Role, rolesOf } from "./abilities.ts";
import { Glyph } from "./Bullet.tsx";
import type { StepProps } from "./state.ts";
import { voiceChosen } from "./StepVoice.tsx";

type Props = Pick<StepProps, "state" | "status" | "choose"> & {
  /** Saves Settings; with nothing behind it in the rehearsal. */
  settle: (settings: Partial<Pick<Status, "otherBrain" | "cloudAgent" | "cloudAccess">>) => Promise<unknown>;
};

export function Abilities({ state, status, choose, settle }: Props) {
  const pick = (role: Role, id: string) => {
    const c = role.choices.find((x) => x.id === id);
    if (!c || c.off || id === role.value) return;
    if (role.id === "think") void choose({ model: id as "claude" | "chatgpt" | "console" }).catch(() => undefined);
    else if (role.id === "voice") { voiceChosen(); void choose({ ears: id as "local" | "live" }).catch(() => undefined); }
    else if (role.id === "limit") void settle({ otherBrain: id === "other" }).catch(() => undefined);
    else if (role.id === "cloud") void settle(cloudChoice(id)).catch(() => undefined);
  };
  return (
    <dl className="onb-abilities" aria-label="Who does what">
        {rolesOf(state, status).map((r) => (
          <div key={r.id} className="onb-ability">
            <Glyph name={r.glyph} state="done" size={28} />
            <dt>{r.label}{(r.note || r.warn) && <small>{r.warn && <span className="onb-ability-warn">{r.warn}</span>}{r.note}</small>}</dt>
            {r.choices.length ? <dd role="group" aria-label={r.label}>
              {r.choices.map((c) => (
                <button key={c.id} type="button" className="onb-chip" aria-pressed={c.id === r.value} disabled={!!c.off} title={c.off} onClick={() => pick(r, c.id)}>{c.label}</button>
              ))}
            </dd> : <dd className="onb-ability-status">{r.value}</dd>}
          </div>
        ))}
      </dl>
  );
}
