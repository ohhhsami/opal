// The answers on a cloud approval card. They are read from the schema, as the card in the owner's chat reads them, so
// both offer the same ones in the same words (plan/23-channels.md). There the yes is number 1; here it is the last button.
import type { Pressing } from "@egg/blocks";
import { approvalAnswers, takesOver, type Approval, type ApprovalAnswer } from "@egg/schema";
import { TakeOver } from "./TakeOver.tsx";

export function CloudAnswers({ hatchling, name, a, k, answer }: { hatchling: string; name: string; a: Approval; k: Pressing; answer: (decision: ApprovalAnswer["decision"]) => void }) {
  if (takesOver(a)) return <TakeOver hatchling={hatchling} name={name} k={k} answer={answer} />;
  return <>{approvalAnswers(a).toReversed().map((o) => (
    <button key={o.decision} type="button" className="egg-button" data-tone={o.decision === "once" ? "accent" : undefined} {...k.button(o.decision)} onClick={() => answer(o.decision)}>{o.label}</button>
  ))}</>;
}
