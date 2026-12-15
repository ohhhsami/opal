import { LiveCards, useLive } from "../personal/Live.tsx";
// Toasts that stay. Anything waiting for the owner's yes or no shows here, wherever they are, until it is answered
// or put away: a proposal, setup, a choice, what a hatchling's cloud computer asks to do, a message to someone, or what
// the heartbeat raised (plan/32-heartbeat.md). Putting one away leaves it waiting where it was raised.
import { focusProps } from "../focus.ts";
import { canAlways, QueuePoints, Icon, PressNote, ProposalMain, useEgg, usePressing } from "@egg/blocks";
import { approvalLabel, CHANNEL_INFO, takesOver } from "@egg/schema";
import { type MouseEvent as Press, useEffect, useLayoutEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { byWho, Choices } from "../stage/Choices.tsx";
import { watch } from "../stage/Work.tsx";
import { answer } from "../stage/answer.ts";
import { getState, go, setState, talkTo, toast, useStore } from "../state.ts";
import { allowCloud, answerable, decideNudge, dismiss, markAnswered, loadDismissed, skipSetup, type Waiting as Item, waitingFor, waitingOwner } from "../waiting.ts";
import { SetupButton, SetupSteps } from "./SetupGuide.tsx";
import { CloudAnswers } from "./CloudAnswers.tsx";
import "./waiting.css";
import { nameOf } from "../stage/floor.ts";

/** Keep toasts short (E18). Every card stays reachable in the bell (E9). */
const SHOWN = 3;
/** What a card cuts to keep its size: two lines of each, and one line of each fact. */
const CUT = ".egg-proposal-title, .waiting-question, .egg-proposal-main > .egg-ink-2, .egg-proposal-main > .egg-ink-3, .egg-proposal-facts, .egg-proposal-facts > span";

/**
 * A card keeps its size. When that cuts something, a chevron in its head, or a press on the words, shows all of it.
 * `always`: a card that takes a reply opens even when nothing is cut, since open it has the reply box.
 * `whole`: it starts open. Something for the world is passed word for word, so every word is in sight.
 */
function useWhole(always = false, whole = false) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(whole);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const look = () => setCut([...el.querySelectorAll<HTMLElement>(CUT)].some((n) => !n.getClientRects().length || n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1));
    look();
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => seen.disconnect();
  });
  const can = cut || open || always;
  // A press on the words, unless it was a drag to select them.
  const press = (e: Press) => { if (can && (e.target as Element).closest?.(CUT) && getSelection()?.isCollapsed !== false) setOpen(!open); };
  return { box, open, can, press, toggle: () => setOpen(!open) };
}

function title(w: Item): string {
  switch (w.kind) {
    case "setup": return w.setup.title;
    case "work": return w.request.title;
    case "review": return w.title;
    case "proposal": return w.proposal.title;
    case "approval": return approvalLabel(w.approval.action);
    case "message": return `To ${w.message.name}`;
    case "nudge": return w.nudge.title;
    case "choice": return w.card.content.question ?? "Choice";
  }
}

function One({ w, listed }: { w: Item; listed?: boolean }) {
  const rt = useEgg();
  const by = waitingOwner(w);
  const [words, setWords] = useState(w.kind === "message" ? w.message.text : "");
  // What the heartbeat raised may concern several: all are named, and the first is the one that acts.
  const name = w.kind === "nudge" ? w.nudge.hatchlings.map((h) => nameOf(rt.definition, h)).join(", ") : nameOf(rt.definition, by ?? "h_first");
  const k = usePressing();
  // A card with several points may not fit one button. Open, it has a box: what is written there goes with the
  // button pressed, or on its own as the reply (plan/23-channels.md, the same as a remark after a number).
  const replies = w.kind === "proposal" || (w.kind === "nudge" && !w.nudge.opens) || (w.kind === "approval" && !takesOver(w.approval));
  const [reply, setReply] = useState("");
  // Something for the world (plan/49-world-posts.md): it goes up or it does not, and what is written is only ever something to leave out.
  const forWorld = w.kind === "proposal" && w.proposal.kind === "world-post";
  const whole = useWhole(replies, forWorld);
  const said = whole.open ? reply.trim() : "";
  const decide = (key: string, accept: boolean, always = false) => { if (w.kind === "proposal") k.press(key, () => rt.decide(w.proposal.id, accept, said || undefined, always)); };
  // What a cloud computer asks is answered there. It stays, turning, until the cloud took the answer.
  const allow = (decision: "once" | "always" | "deny") => { if (w.kind === "approval") k.press(decision, () => allowCloud(w.hatchling, w.approval.id, decision, said)); };
  // A message to someone. The owner may change its words first; what is in the box is what goes.
  const deliver = (decision: "send" | "always" | "deny") => {
    if (w.kind !== "message") return;
    const changed = words.trim() && words.trim() !== w.message.text ? { text: words.trim() } : {};
    k.press(decision, () => post<{ ok: boolean; status?: string; note?: string; error?: string }>(`/api/messages/${w.message.id}`, { decision, ...changed }).then((r) => {
      setState((s) => ({ messages: s.messages.filter((m) => m.id !== w.message.id) }));
      toast(!r.ok ? r.error ?? "Not sent" : r.status === "sent" ? `Sent to ${w.message.name}` : r.status === "failed" ? `Not sent: ${r.note ?? ""}` : "Not sent");
    }));
  };
  const take = (yes: boolean) => { if (w.kind === "nudge") k.press(yes ? "take" : "later", () => decideNudge(w.nudge.id, yes, yes ? said : "")); };
  // A nudge for a look of the owner's own opens the page, and is taken: no helper runs for it.
  const look = () => { if (w.kind !== "nudge" || w.nudge.opens?.kind !== "page") return; go({ page: w.nudge.opens.id, stage: "closed", room: false, record: null, overlay: null, chat: false }); take(true); };
  const mine = w.kind === "nudge" && !!w.nudge.opens;
  // The words alone: nothing goes in as it was, and the hatchling does what they say. A task is taken with them.
  const send = () => { if (!said || k.busy) return; if (w.kind === "proposal") decide("reply", false); else if (w.kind === "approval") allow("deny"); else take(true); };
  const replyBox = replies && whole.open ? <span className="waiting-reply" onClick={(e) => e.stopPropagation()}>
    <textarea className="egg-input" aria-label={forWorld ? "Leave out" : "Reply"} placeholder={forWorld ? "Leave out" : "Reply"} rows={Math.min(5, Math.max(1, reply.split("\n").length, Math.ceil(reply.length / 34)))} value={reply} onChange={(e) => setReply(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
    <button type="button" className="egg-icon-button" data-tone="accent" aria-label="Send reply" {...k.button("reply")} disabled={!said || !!k.busy} onClick={send}><Icon name="corner-down-left" size={13} /></button>
      </span> : null;
  // Its name opens the place it was raised: the conversation for a proposal, the canvas for a choice, the hatchling's sheet for its computer.
  const open = () => (w.kind === "choice" ? go({ stage: "open" }) : w.kind === "message" ? go({ overlay: "settings" }) : w.kind === "approval" ? go({ overlay: "hatchling", subject: w.hatchling }) : by && by !== "h_first" && rt.definition.hatchlings[by] ? talkTo(by) : go({ chat: true, talk: null, to: null }));
  const label = title(w);
  return (
    <div {...focusProps(w.kind, w.key, label)} ref={whole.box} className="waiting-toast egg-surface" role="alertdialog" aria-label={label} data-cut={whole.can || undefined} data-open={whole.open || undefined} onClick={whole.press}>
      <header className="waiting-head">
        <span className="egg-pulse" />
        <button type="button" className="egg-bare waiting-who" onClick={open}>{name}</button>
        {answerable(w) && <button type="button" className="egg-bare waiting-answered" {...k.button("answered")} onClick={() => k.press("answered", () => markAnswered(w))}>Already answered</button>}
        {whole.can && <button type="button" className="egg-icon-button" aria-label={whole.open ? "Show less" : "Show all"} aria-expanded={whole.open} onClick={whole.toggle}><Icon name={whole.open ? "chevron-up" : "chevron-down"} size={14} /></button>}
        {!listed && <button type="button" className="egg-icon-button" aria-label="Dismiss" onClick={() => dismiss(w.key)}><Icon name="x" size={14} /></button>}
      </header>
      {w.because && <span className="waiting-because egg-ink-3">{w.because.title}</span>}
      {w.kind === "proposal" ? <>
        <ProposalMain p={w.proposal} />
        {replyBox}
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("no")} onClick={() => decide("no", false)}>{forWorld ? "Skip" : "Decline"}</button>
          {canAlways(w.proposal) && <button type="button" className="egg-button" {...k.button("always")} onClick={() => decide("always", true, true)}>Always</button>}
          <button type="button" className="egg-button" data-tone="accent" {...k.button("yes")} onClick={() => decide("yes", true)}>{forWorld ? "Post" : "Accept"}</button>
        </div>
      </> : w.kind === "setup" ? <>
        <div className="setup-guide">
          <span className="waiting-question">{label}</span>
          <SetupSteps steps={w.setup.steps} />
        </div>
        <div className="waiting-actions">
          {w.setup.target.kind !== "helper-model" && <button type="button" className="egg-button" {...k.button("skip")} onClick={() => k.press("skip", () => skipSetup(w.key))}>Not now</button>}
          {w.setup.target.kind === "retry-computer" && w.setup.target.full &&
            <SetupButton target={{ kind: "computers", hatchling: w.setup.hatchling, retry: w.key }} accent disabled={!!k.busy} />}
          {w.setup.target.kind === "retry-computer"
            ? <button type="button" className="egg-button" data-tone={w.setup.target.full ? undefined : "accent"} {...k.button("retry")} onClick={() => k.press("retry", async () => { await post("/api/setup/requests/" + encodeURIComponent(w.key) + "/retry"); })}>Retry setup</button>
            : <SetupButton target={w.setup.target} accent disabled={!!k.busy} />}
        </div>
      </> : w.kind === "work" || w.kind === "review" ? <>
        <div className="egg-proposal-main">
          <span className="waiting-question">{label}</span>
          <span className="egg-ink-2">{w.detail}</span>
        </div>
        <div className="waiting-actions">
          <button type="button" className="egg-button" data-tone="accent" onClick={() => {
            setState({ bell: false });
            if (w.kind === "work") {
              go({ overlay: null });
              watch(w.request.id);
            } else if ("growth" in w.target) go({ overlay: "growth", subject: w.target.growth });
            else {
              const id = w.target.draft;
              setState(s => ({ creatureDrafts: [...s.creatureDrafts.filter(d => d.id !== id), ...s.creatureDrafts.filter(d => d.id === id)] }));
              go({ overlay: null });
            }
          }}>{w.action}</button>
        </div>
      </> : w.kind === "message" ? <>
        <div className="egg-proposal-main">
          <span className="waiting-question">To {w.message.name}<span className="egg-ink-3"> · {CHANNEL_INFO[w.message.channel]?.name ?? w.message.channel}</span></span>
          <textarea className="waiting-words" aria-label="Message" rows={Math.min(5, Math.max(2, Math.ceil(words.length / 42)))} value={words} onChange={(e) => setWords(e.target.value)} />
        </div>
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("deny")} onClick={() => deliver("deny")}>Deny</button>
          <button type="button" className="egg-button" {...k.button("always")} onClick={() => deliver("always")}>Always</button>
          <button type="button" className="egg-button" data-tone="accent" {...k.button("send")} disabled={!words.trim() || !!k.busy} onClick={() => deliver("send")}>Send</button>
        </div>
      </> : w.kind === "approval" ? <>
        <div className="egg-proposal-main"><span className="waiting-question">{approvalLabel(w.approval.action)}</span>{w.approval.detail && <QueuePoints className="egg-ink-2" text={w.approval.detail} />}</div>
        {replyBox}
        <div className="waiting-actions">
          <CloudAnswers hatchling={w.hatchling} name={name} a={w.approval} k={k} answer={allow} />
        </div>
      </> : w.kind === "nudge" ? <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.nudge.title}</span>{w.nudge.detail && <QueuePoints className="egg-ink-2" text={w.nudge.detail} />}</div>
        {replyBox}
        <div className="waiting-actions">
          <button type="button" className="egg-button" {...k.button("later")} onClick={() => take(false)}>Not now</button>
          {w.nudge.opens?.kind === "app"
            ? <a className="egg-button" data-tone="accent" href={w.nudge.opens.id} target="_blank" rel="noopener noreferrer" onClick={() => take(true)}>{w.nudge.label}</a>
            : <button type="button" className="egg-button" data-tone="accent" {...k.button("take")} onClick={() => (mine ? look() : take(true))}>{mine ? w.nudge.label : byWho(nameOf(rt.definition, w.nudge.hatchlings[0] ?? "h_first"), w.nudge.label)}</button>}
        </div>
      </> : <>
        <div className="egg-proposal-main"><span className="waiting-question">{w.card.content.question}</span></div>
        <div className="waiting-actions"><Choices options={w.card.content.options ?? []} several={w.card.content.several} doer={w.card.content.doer ? nameOf(rt.definition, w.card.content.doer) : undefined} onAnswer={(picks) => answer(w.card.content.askId ?? "", picks)} /></div>
      </>}
      <PressNote p={k} />
    </div>
  );
}

function useWaiting(all: boolean): Item[] {
  const growth = useStore(s => s.growth);
  const creatureDrafts = useStore(s => s.creatureDrafts);
  const requests = useStore(s => s.requests);
  const watching = useStore(s => s.watching);
  const otherDecisions = useStore(s => s.otherDecisions);
  const otherQuestions = useStore(s => s.otherQuestions);
  const definition = useStore(s => s.definition);
  const setups = useStore(s => s.setups);
  const proposals = useStore((s) => s.proposals);
  const cards = useStore((s) => s.cards);
  const approvals = useStore((s) => s.approvals);
  const messages = useStore((s) => s.messages);
  const nudges = useStore((s) => s.nudges);
  const dismissed = useStore((s) => s.dismissed);
  const answered = useStore((s) => s.answered);
  const nav = useStore((s) => s.nav);
  return waitingFor({ growth, creatureDrafts, requests, otherDecisions, otherQuestions, definition, watching, proposals, setups, cards, approvals, messages, nudges, dismissed, answered, nav }, Date.now(), all);
}

/** The bell in the top bar collects everything that waits, including what was put away. It is there only while something does. */
export function WaitingBell() {
  const live=useLive();
  const count = useWaiting(true).length + live.length;
  const open = useStore((s) => s.bell);
  useEffect(() => { if (!count && open) setState({ bell: false }); }, [count, open]);
  if (!count) return null;
  return <button type="button" className="egg-icon-button waiting-bell" aria-label="Waiting for you" aria-pressed={open} data-dot={(count > 0 && !open) || undefined} onClick={() => setState({ bell: !open })}><Icon name="bell" size={16} filled={open} />{live[0] && <span className="pw-bell-line">{live[0].title}</span>}</button>;
}

/** With the bell open its list takes the toasts' place. Pressing anywhere else shuts it. */
export function Waiting() {
  const bell = useStore((s) => s.bell);
  const all = useWaiting(bell);
  useEffect(loadDismissed, []);
  const inSetup = useStore(s => s.nav.overlay === "apps" || s.nav.overlay === "settings"
    || (s.nav.overlay === "hatchling" && s.setups.some(p => p.target.kind === "helper-model" && p.hatchling === s.nav.subject)));
  // Recheck saved cards on load and on return from setup. Opening a control grants nothing.
  useEffect(() => {
    if (!inSetup && getState().setups.length) void post("/api/setup/requests/refresh").catch(() => undefined);
  }, [inSetup]);
  useEffect(() => {
    if (!bell) return;
    const down = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.(".waiting, .waiting-bell, .chrome-talk")) setState({ bell: false }); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setState({ bell: false }); };
    addEventListener("mousedown", down, true);
    addEventListener("keydown", key, true);
    return () => { removeEventListener("mousedown", down, true); removeEventListener("keydown", key, true); };
  }, [bell]);
  const live=useLive();
  if (!all.length && !live.length) return null;
  const shown = bell ? all.length : SHOWN;
  return (
    <div className="waiting" data-list={bell || undefined}>
      <LiveCards bell={bell}/>
      {all.slice(0, shown).map((w) => <One key={w.key} w={w} listed={bell} />)}
      {all.length > shown && <span className="waiting-more egg-num">+{all.length - shown}</span>}
    </div>
  );
}
