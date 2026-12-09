// A talk: a conversation that is not a thread. The user with a helper, two hatchlings, or a group. With more than
// one hatchling in it, each of their bubbles carries the face of the one who said it.
import { Icon } from "@egg/blocks";
import type { Bubble, TalkInfo } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { get } from "../api.ts";
import { setState, useStore } from "../state.ts";
import { GameBuildProgress } from "./GameBuildProgress.tsx";
import { Conversations } from "./Conversations.tsx";
import { Face, Faces, hatchlingName } from "./Face.tsx";
import { useReceiptCaption } from "./receipt-caption.ts";
import { chatTranscript, isChatUpdate } from "./chat-transcript.ts";
import { BubbleContent, ChatUpdates } from "./BubbleContent.tsx";
import { ChatsButton } from "./ChatsButton.tsx";

const NONE: Bubble[] = [];
const BUSY = ["running", "checking"];

/** `members` is who is in it before the daemon has said: a helper's talk can be opened before anything is said in it. */
export function TalkThread({ id, members: before = [], page = false }: { id: string; members?: string[]; page?: boolean }) {
  const definition = useStore((s) => s.definition);
  const stored = useStore((s) => s.talkBubbles[id] ?? NONE);
  const receipt = useReceiptCaption(stored, id);
  const [talk, setTalk] = useState<TalkInfo | null>(null);
  const [listing, setListing] = useState(false);
  const members = [...(talk?.members ?? before)].sort((a, b) => (a === "h_first" ? -1 : b === "h_first" ? 1 : 0));
  const bubbles = chatTranscript(stored.filter(b => !isChatUpdate(b)), members[0] ?? id.replace(/^w\./, ""));
  const game = id.startsWith("m.g");
  const speaker = useStore((s) => game ? null : members.find((m) => s.live[m]) ?? null);
  const text = useStore((s) => (speaker ? s.live[speaker] ?? "" : ""));
  const live = speaker ? ([speaker, text] as const) : null;
  const busy = useStore((s) => game ? Object.values(s.work).some(items => items.some(w => w.talk === id && !w.ended && BUSY.includes(w.status))) : members.some((m) => BUSY.includes(s.running[m] ?? "")));
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setTalk(null);
    void get<{ talk: TalkInfo; bubbles: Bubble[] }>(`/api/talks/${id}`).then((r) => { setTalk(r.talk); setState((s) => ({ talkBubbles: { ...s.talkBubbles, [id]: r.bubbles } })); }).catch(() => setState((s) => ({ talkBubbles: { ...s.talkBubbles, [id]: s.talkBubbles[id] ?? [] } })));
  }, [id]);
  const draft = live ? live[1].replace(/```[\s\S]*$/, "").split(/(?<=[.!?])\s/).slice(0, 2).join(" ").slice(0, 160) : "";
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [bubbles.length, draft, receipt, listing]);
  const many = members.length > 1;
  const said = (b: Bubble) => (many && b.who === "hatchling" && b.hatchling
    ? <div key={b.id} className="said"><Face id={b.hatchling} size={22} /><div className="bubble" data-who="hatchling"><BubbleContent bubble={b} /></div></div>
    : <div key={b.id} className="bubble" data-who={b.who}><BubbleContent bubble={b} /></div>);
  return (
    <div className="thread egg-surface" data-egg-panel data-talk={id}>
      <header className="thread-head">
        <span className="presence talk-faces" data-busy={busy || undefined}>{members.length > 0 && <Faces ids={members} size={many ? 22 : 28} />}</span>
        {page
          ? <span className="thread-title"><span>{talk?.title ?? members.map((m) => hatchlingName(definition, m)).join(" · ")}</span></span>
          : <button type="button" className="thread-title" aria-expanded={listing} aria-label="Conversations" onClick={() => setListing(!listing)}><span>{talk?.title ?? members.map((m) => hatchlingName(definition, m)).join(" · ")}</span><Icon name="chevron-down" size={14} /></button>}
        <ChatsButton page={page} />
      </header>
      {listing ? <Conversations onDone={() => setListing(false)} /> : (
        <><ChatUpdates key={id} bubbles={stored} /><div className="bubbles">
          {(page ? bubbles : bubbles.slice(-40)).map((b) => (b.mark === "compacted" ? <div key={b.id} className="thread-mark"><span>Earlier part summarised</span></div> : said(b)))}
          {receipt && <div className="bubble" data-who="hatchling" data-draft>{receipt}</div>}
          {draft && live && (many ? <div className="said"><Face id={live[0]} size={22} /><div className="bubble" data-who="hatchling" data-draft>{draft}</div></div> : <div className="bubble" data-who="hatchling" data-draft>{draft}</div>)}
          <div ref={end} />
        </div>{game && <GameBuildProgress key={id} talk={id} />}</>
      )}
    </div>
  );
}
