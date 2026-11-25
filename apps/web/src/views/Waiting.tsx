// Toasts that stay. Anything waiting for the owner's yes or no shows here, wherever they are, until it is answered
// or put away: a proposal, a choice, or what a hatchling's cloud computer asks to do. Putting one away leaves it
// waiting where it was raised.
import { Icon, ProposalMain, useEgg } from "@egg/blocks";
import { useEffect } from "react";
import { post } from "../api.ts";
import { answer } from "../stage/voice.ts";
import { go, setState, talkTo, toast, useStore } from "../state.ts";
import { dismiss, loadDismissed, type Waiting as Item, waitingFor } from "../waiting.ts";
import "./waiting.css";

/** No scrolling (E18): a few show, and a count says how many more there are. */
const SHOWN = 3;

function One({ w }: { w: Item }) {
  const rt = useEgg();
  const by = w.kind === "proposal" ? w.proposal.hatchling : w.kind === "approval" ? w.hatchling : w.card.by;
  const name = by ? rt.definition.hatchlings[by]?.name ?? "Hatchling" : "Hatchling";
  const decide = (accept: boolean) => { if (w.kind === "proposal") void rt.decide(w.proposal.id, accept).catch((e: Error) => toast(e.message)); };
  // What a cloud computer asks is answered there. The toast goes at once; a refusal brings it back with the next look.
  const allow = (decision: "once" | "always" | "deny") => {
    if (w.kind !== "approval") return;
    setState((s) => ({ approvals: { ...s.approvals, [w.hatchling]: (s.approvals[w.hatchling] ?? []).filter((a) => a.id !== w.approval.id) } }));
    void post(`/api/cloud/${w.hatchling}/approve`, { approval: w.approval.id, decision }).catch((e: Error) => toast(e.message));
  };
  // Its name opens the place it was raised: the conversation for a proposal, the canvas for a choice, the hatchling's sheet for its computer.
  const open = () => (w.kind === "choice" ? go({ stage: "open" }) : w.kind === "approval" ? go({ overlay: "hatchling", subject: w.hatchling }) : by && by !== "h_first" && rt.definition.hatchlings[by] ? talkTo(by) : go({ chat: true, talk: null, to: null }));
  const label = w.kind === "proposal" ? w.proposal.title : w.kind === "approval" ? w.approval.action : w.card.content.question;
  return (
    <div className="waiting-toast egg-surface" role="alertdialog" aria-label={label}>
      <header className="waiting-head">
        <span className="egg-pulse" />
        <button type="button" className="egg-bare waiting-who" onClick={open}>{name}</button>
        <button type="button" className="egg-icon-button" aria-label="Dismiss" onClick={() => dismiss(w.key)}><Icon name="x" size={14} /></button>
      </header>
      {w.kind === "proposal" ? <>
        <ProposalMain p={w.proposal} />
        <div className="waiting-actions">
          <button type="button" className="egg-button" onClick={() => decide(false)}>Decline</button>
          <button type="button" className="egg-button" data-tone="accent" onClick={() => decide(true)}>Accept</button>
        </div>
      </> : w.kind === "approval" ? <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.approval.action}</span>{w.approval.detail && <span className="egg-ink-2">{w.approval.detail}</span>}</div>
        <div className="waiting-actions">
          <button type="button" className="egg-button" onClick={() => allow("deny")}>Deny</button>
          <button type="button" className="egg-button" onClick={() => allow("always")}>Always</button>
          <button type="button" className="egg-button" data-tone="accent" onClick={() => allow("once")}>Once</button>
        </div>
      </> : <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.card.content.question}</span></div>
        <div className="waiting-actions">{(w.card.content.options ?? []).map((o) => <button type="button" key={o} className="egg-button" onClick={() => answer(w.card.content.askId ?? "", o)}>{o}</button>)}</div>
      </>}
    </div>
  );
}

export function Waiting() {
  const proposals = useStore((s) => s.proposals);
  const cards = useStore((s) => s.cards);
  const approvals = useStore((s) => s.approvals);
  const dismissed = useStore((s) => s.dismissed);
  const nav = useStore((s) => s.nav);
  useEffect(loadDismissed, []);
  const all = waitingFor({ proposals, cards, approvals, dismissed, nav });
  if (!all.length) return null;
  return (
    <div className="waiting">
      {all.slice(0, SHOWN).map((w) => <One key={w.key} w={w} />)}
      {all.length > SHOWN && <span className="waiting-more egg-num">+{all.length - SHOWN}</span>}
    </div>
  );
}
