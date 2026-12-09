// The chats page, grown from the chat overlay: the conversation in a more usual chat layout. On the left, Opal and
// every helper, and below them every other conversation with the faces of who is in it. In the middle, the one open,
// with the talk line under it as it always is (voice and typing). On the right, what the helper's own window holds.
// Picking a helper opens its own conversation; picking Opal opens today's thread, the one used last. Opal has no
// body to press at home, so with only Opal in it there is no right side. The right side folds to a strip of faces,
// and stays folded until opened again. The room blurs as for Mission Control.
import { Icon } from "@egg/blocks";
import type { TalkInfo } from "@egg/schema";
import { setRoomBlur } from "@egg/shell";
import { useEffect, useState } from "react";
import { post } from "../api.ts";
import { getState, go, setState, useStore } from "../state.ts";
import { Face, Faces, hatchlingName } from "../stage/Face.tsx";
import { useConversationRows, type Row } from "../stage/Conversations.tsx";
import { Thread } from "../stage/Stage.tsx";
import { TalkThread } from "../stage/Talk.tsx";
import { HatchlingDetails } from "./Hatchling.tsx";
import "./chats.css";

const BUSY = ["queued", "running", "checking", "waiting", "paused"];
const FOLDED = "egg.chats.folded";

function keptFold(): boolean {
  try { return globalThis.localStorage?.getItem(FOLDED) === "1"; } catch { return false; }
}

function keepFold(folded: boolean): void {
  try { if (folded) localStorage.setItem(FOLDED, "1"); else localStorage.removeItem(FOLDED); } catch { /* this session only */ }
}

/** Opal's thread, or a helper's own conversation, without leaving the page. */
function openHelper(id: string): void {
  if (id !== "h_first") {
    setState((s) => (s.talkBubbles[`w.${id}`] ? {} : { talkBubbles: { ...s.talkBubbles, [`w.${id}`]: [] } }));
    return go({ chat: true, to: id, talk: null });
  }
  go({ chat: true, to: null, talk: null });
  const today = getState().threads[0];
  if (today && today.id !== getState().thread) void post(`/api/threads/${today.id}/open`).catch(() => undefined);
}

function openThread(id: string): void {
  go({ chat: true, to: null, talk: null });
  if (id !== getState().thread) void post(`/api/threads/${id}/open`).catch(() => undefined);
}

function openTalk(t: TalkInfo): void {
  if (t.kind === "helper") return openHelper(t.members[0]!);
  go({ chat: true, to: null, talk: t.id });
}

export function Chats() {
  const definition = useStore((s) => s.definition);
  const running = useStore((s) => s.running);
  const raised = useStore((s) => s.raised);
  const to = useStore((s) => (s.nav.to && s.definition.hatchlings[s.nav.to] ? s.nav.to : null));
  const talkId = useStore((s) => s.nav.talk);
  const talk = useStore((s) => s.talks.find((t) => t.id === s.nav.talk) ?? null);
  const rows = useConversationRows(() => undefined, { thread: openThread, talk: openTalk });
  const helpers = Object.values(definition.hatchlings).sort((a, b) => (a.kind === "first" ? -1 : b.kind === "first" ? 1 : 0));
  // Helpers' own conversations are the helpers above; everything else is a row below.
  const list: Row[] = [...rows.you, ...rows.hatchlings, ...rows.groups].filter((r) => !r.helper).sort((a, b) => (a.at < b.at ? 1 : -1));
  const now = talkId ? null : to ?? "h_first";
  const members = (talk ? talk.members : [now ?? "h_first"]).filter((m) => m !== "h_first" && definition.hatchlings[m]);
  const [picked, setPicked] = useState<string | null>(null);
  const about = picked && members.includes(picked) ? picked : members[0];
  const [folded, setFolded] = useState(keptFold);
  const fold = (on: boolean) => { setFolded(on); keepFold(on); };
  useEffect(() => { setRoomBlur("chats", 80); return () => setRoomBlur("chats", 0); }, []);
  const fresh = () => { void post("/api/threads").catch(() => undefined); go({ chat: true, to: null, talk: null }); };

  return (
    <div className="chats" role="region" aria-label="Chats">
      <nav className="chats-list" data-egg-panel>
        <div className="chats-helpers">
          {helpers.map((h) => (
            <button key={h.id} type="button" className="chats-row" aria-current={h.id === now || undefined} data-busy={BUSY.includes(running[h.id] ?? "") || undefined} data-raised={!!raised[h.id] || undefined} onClick={() => openHelper(h.id)}>
              <Face id={h.id} size={30} /><span className="chats-name">{hatchlingName(definition, h.id)}</span>
            </button>
          ))}
        </div>
        <div className="chats-threads-head">
          <span>Threads</span>
          <button type="button" className="egg-icon-button" aria-label="New conversation" onClick={fresh}><Icon name="plus" size={15} /></button>
        </div>
        <div className="chats-threads">
          {list.map((r) => (
            <div key={r.key} className="chats-thread" aria-current={r.current || undefined}>
              <button type="button" className="chats-row" onClick={r.open}>
                <span className="chats-faces">{r.user && r.members.length > 1 && <span className="convo-you"><Icon name="user" size={12} /></span>}<Faces ids={r.members} size={r.members.length > 1 ? 22 : 26} /></span>
                <span className="chats-text"><span>{r.title}</span><small>{r.sub}</small></span>
              </button>
              {r.remove && <button type="button" className="egg-icon-button" aria-label="Delete conversation" onClick={r.remove}><Icon name="trash-2" size={13} /></button>}
            </div>
          ))}
        </div>
      </nav>
      <main className="chats-main">
        {talkId ? <TalkThread key={talkId} id={talkId} page /> : to ? <TalkThread key={to} id={`w.${to}`} members={[to]} page /> : <Thread page />}
      </main>
      {about && (folded ? (
        <aside className="chats-about" data-folded data-egg-panel>
          <button type="button" className="egg-icon-button" aria-label="Show helper" data-tip="Show helper" onClick={() => fold(false)}><Icon name="panel-right" size={16} /></button>
          {members.map((m) => <button key={m} type="button" className="convo-face" aria-label={hatchlingName(definition, m)} data-tip={hatchlingName(definition, m)} onClick={() => { setPicked(m); fold(false); }}><Face id={m} size={30} /></button>)}
        </aside>
      ) : (
        <aside className="chats-about" data-egg-panel>
          <button type="button" className="egg-icon-button chats-fold" aria-label="Hide helper" data-tip="Hide helper" onClick={() => fold(true)}><Icon name="panel-right" size={16} /></button>
          {members.length > 1 && (
            <div className="chats-members" role="group" aria-label="Who is in it">
              {members.map((m) => <button key={m} type="button" className="convo-face" aria-pressed={m === about} aria-label={hatchlingName(definition, m)} data-tip={hatchlingName(definition, m)} onClick={() => setPicked(m)}><Face id={m} size={26} /></button>)}
            </div>
          )}
          <HatchlingDetails key={about} id={about} />
        </aside>
      ))}
    </div>
  );
}
