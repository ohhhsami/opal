// Toasts that stay. Anything waiting for the owner's yes or no shows here, wherever they are, until it is answered
// or put away: a proposal, a choice, what a hatchling's cloud computer asks to do, a message to someone, or what
// the heartbeat raised (plan/32-heartbeat.md). Putting one away leaves it waiting where it was raised.
import { canAlways, Icon, PressNote, ProposalMain, useEgg, usePressing } from "@egg/blocks";
import { CHANNEL_INFO } from "@egg/schema";
import { useEffect, useState } from "react";
import { post } from "../api.ts";
import { Choices } from "../stage/Choices.tsx";
import { answer } from "../stage/voice.ts";
import { go, setState, talkTo, toast, useStore } from "../state.ts";
import { allowCloud, decideNudge, dismiss, loadDismissed, type Waiting as Item, waitingFor } from "../waiting.ts";
import "./waiting.css";
import { nameOf } from "../stage/floor.ts";

/** No scrolling (E18): a few show, and a count says how many more there are. The bell's list holds more. */
const SHOWN = 3;
const LISTED = 5;

function One({ w, listed }: { w: Item; listed?: boolean }) {
  const rt = useEgg();
  const by = w.kind === "proposal" ? w.proposal.hatchling : w.kind === "approval" ? w.hatchling : w.kind === "message" ? w.message.hatchling : w.kind === "nudge" ? w.nudge.hatchlings[0] : w.card.by;
  const [words, setWords] = useState(w.kind === "message" ? w.message.text : "");
  // What the heartbeat raised may concern several: all are named, and the first is the one that acts.
  const name = w.kind === "nudge" ? w.nudge.hatchlings.map((h) => nameOf(rt.definition, h)).join(", ") : nameOf(rt.definition, by ?? "h_first");
  const k = usePressing();
  const decide = (key: string, accept: boolean, always = false) => { if (w.kind === "proposal") k.press(key, () => rt.decide(w.proposal.id, accept, undefined, always)); };
  // What a cloud computer asks is answered there. It stays, turning, until the cloud took the answer.
  const allow = (decision: "once" | "always" | "deny") => { if (w.kind === "approval") k.press(decision, () => allowCloud(w.hatchling, w.approval.id, decision)); };
  // A message to someone. The owner may change its words first; what is in the box is what goes.
  const send = (decision: "send" | "always" | "deny") => {
    if (w.kind !== "message") return;
    const changed = words.trim() && words.trim() !== w.message.text ? { text: words.trim() } : {};
    k.press(decision, () => post<{ ok: boolean; status?: string; note?: string; error?: string }>(`/api/messages/${w.message.id}`, { decision, ...changed }).then((r) => {
      setState((s) => ({ messages: s.messages.filter((m) => m.id !== w.message.id) }));
      toast(!r.ok ? r.error ?? "Not sent" : r.status === "sent" ? `Sent to ${w.message.name}` : r.status === "failed" ? `Not sent: ${r.note ?? ""}` : "Not sent");
    }));
  };
  const take = (yes: boolean) => { if (w.kind === "nudge") k.press(yes ? "take" : "later", () => decideNudge(w.nudge.id, yes)); };
  // Its name opens the place it was raised: the conversation for a proposal, the canvas for a choice, the hatchling's sheet for its computer.
  const open = () => (w.kind === "choice" ? go({ stage: "open" }) : w.kind === "message" ? go({ overlay: "settings" }) : w.kind === "approval" ? go({ overlay: "hatchling", subject: w.hatchling }) : by && by !== "h_first" && rt.definition.hatchlings[by] ? talkTo(by) : go({ chat: true, talk: null, to: null }));
  const label = w.kind === "proposal" ? w.proposal.title : w.kind === "approval" ? w.approval.action : w.kind === "message" ? `To ${w.message.name}` : w.kind === "nudge" ? w.nudge.title : w.card.content.question;
  return (
    <div className="waiting-toast egg-surface" role="alertdialog" aria-label={label}>
      <header className="waiting-head">
        <span className="egg-pulse" />
        <button type="button" className="egg-bare waiting-who" onClick={open}>{name}</button>
        {!listed && <button type="button" className="egg-icon-button" aria-label="Dismiss" onClick={() => dismiss(w.key)}><Icon name="x" size={14} /></button>}
      </header>
      {w.kind === "proposal" ? <>
        <ProposalMain p={w.proposal} />
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("no")} onClick={() => decide("no", false)}>Decline</button>
          {canAlways(w.proposal) && <button type="button" className="egg-button" {...k.button("always")} onClick={() => decide("always", true, true)}>Always</button>}
          <button type="button" className="egg-button" data-tone="accent" {...k.button("yes")} onClick={() => decide("yes", true)}>Accept</button>
        </div>
      </> : w.kind === "message" ? <>
        <div className="egg-proposal-main">
          <span className="waiting-question">To {w.message.name}<span className="egg-ink-3"> · {CHANNEL_INFO[w.message.channel]?.name ?? w.message.channel}</span></span>
          <textarea className="waiting-words" aria-label="Message" rows={Math.min(5, Math.max(2, Math.ceil(words.length / 42)))} value={words} onChange={(e) => setWords(e.target.value)} />
        </div>
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("deny")} onClick={() => send("deny")}>Deny</button>
          <button type="button" className="egg-button" {...k.button("always")} onClick={() => send("always")}>Always</button>
          <button type="button" className="egg-button" data-tone="accent" {...k.button("send")} disabled={!words.trim() || !!k.busy} onClick={() => send("send")}>Send</button>
        </div>
      </> : w.kind === "approval" ? <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.approval.action}</span>{w.approval.detail && <span className="egg-ink-2">{w.approval.detail}</span>}</div>
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("deny")} onClick={() => allow("deny")}>Deny</button>
          <button type="button" className="egg-button" {...k.button("always")} onClick={() => allow("always")}>Always</button>
          <button type="button" className="egg-button" data-tone="accent" {...k.button("once")} onClick={() => allow("once")}>Once</button>
        </div>
      </> : w.kind === "nudge" ? <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.nudge.title}</span>{w.nudge.detail && <span className="egg-ink-2">{w.nudge.detail}</span>}</div>
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("later")} onClick={() => take(false)}>Not now</button>
          <button type="button" className="egg-button" data-tone="accent" {...k.button("take")} onClick={() => take(true)}>{w.nudge.label}</button>
        </div>
      </> : <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.card.content.question}</span></div>
        <div className="waiting-actions"><Choices options={w.card.content.options ?? []} several={w.card.content.several} onAnswer={(picks) => answer(w.card.content.askId ?? "", picks)} /></div>
      </>}
      <PressNote p={k} />
    </div>
  );
}

function useWaiting(all: boolean): Item[] {
  const proposals = useStore((s) => s.proposals);
  const cards = useStore((s) => s.cards);
  const approvals = useStore((s) => s.approvals);
  const messages = useStore((s) => s.messages);
  const nudges = useStore((s) => s.nudges);
  const dismissed = useStore((s) => s.dismissed);
  const nav = useStore((s) => s.nav);
  return waitingFor({ proposals, cards, approvals, messages, nudges, dismissed, nav }, Date.now(), all);
}

/** The bell in the top bar collects everything that waits, including what was put away. It is there only while something does. */
export function WaitingBell() {
  const count = useWaiting(true).length;
  const open = useStore((s) => s.bell);
  useEffect(() => { if (!count && open) setState({ bell: false }); }, [count, open]);
  if (!count) return null;
  return <button type="button" className="egg-icon-button waiting-bell" aria-label="Waiting for you" aria-pressed={open} data-dot={(count > 0 && !open) || undefined} onClick={() => setState({ bell: !open })}><Icon name="bell" size={16} filled={open} /></button>;
}

/** With the bell open its list takes the toasts' place. Pressing anywhere else shuts it. */
export function Waiting() {
  const bell = useStore((s) => s.bell);
  const all = useWaiting(bell);
  useEffect(loadDismissed, []);
  useEffect(() => {
    if (!bell) return;
    const down = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.(".waiting, .waiting-bell")) setState({ bell: false }); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setState({ bell: false }); };
    addEventListener("mousedown", down, true);
    addEventListener("keydown", key, true);
    return () => { removeEventListener("mousedown", down, true); removeEventListener("keydown", key, true); };
  }, [bell]);
  if (!all.length) return null;
  const shown = bell ? LISTED : SHOWN;
  return (
    <>
      <div className="waiting" data-list={bell || undefined}>
        {all.slice(0, shown).map((w) => <One key={w.key} w={w} listed={bell} />)}
        {all.length > shown && <span className="waiting-more egg-num">+{all.length - shown}</span>}
      </div>
      {/* The room blurred round them, at home. After the column, which it is anchored to. */}
      <div className="waiting-halo" aria-hidden><i /><i /><i /><i /></div>
    </>
  );
}
