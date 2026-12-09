// Every conversation, in three tabs. You: yours with Opal (the threads), with each helper, and about
// each thing made apart (a game, a world, a figure, a body), by its name.
// Hatchlings: two hatchlings talking on their own. Groups: several hatchlings, with you or without.
// A row shows whose it is by face. Picking a face above the tabs keeps only the conversations that hatchling is in.
import { Icon } from "@egg/blocks";
import type { TalkInfo } from "@egg/schema";
import { useState } from "react";
import { del, post } from "../api.ts";
import { go, openTalk, setState, talkTo, useStore } from "../state.ts";
import { Face, Faces, hatchlingName } from "./Face.tsx";

type Tab = "you" | "hatchlings" | "groups";
export type Row = { key: string; members: string[]; user: boolean; helper: boolean; title: string; sub: string; at: string; current: boolean; open: () => void; remove?: () => void };

export const day = (at: string) => { const d = new Date(at); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
const tabOf = (t: TalkInfo | undefined): Tab => (t?.kind === "pair" ? "hatchlings" : t?.kind === "group" ? "groups" : "you");

/** Every conversation as a row, whatever tab it is under. `onDone` runs after a row is opened. */
export function useConversationRows(onDone: () => void, open: { thread?: (id: string) => void; talk?: (t: TalkInfo) => void } = {}): Record<Tab, Row[]> {
  const definition = useStore((s) => s.definition);
  const threads = useStore((s) => s.threads);
  const talks = useStore((s) => s.talks);
  const current = useStore((s) => s.thread);
  const nav = useStore((s) => s.nav);
  const names = (ids: string[]) => [...ids].sort((a, b) => (a === "h_first" ? -1 : b === "h_first" ? 1 : 0)).map((id) => hatchlingName(definition, id)).join(" · ");
  const inThread = !nav.talk && !nav.to;
  const rows: Record<Tab, Row[]> = { you: [], hatchlings: [], groups: [] };
  for (const t of threads) rows.you.push({
    key: t.id, members: ["h_first"], user: true, helper: false, title: t.title || "New conversation", sub: `${day(t.at)}${t.cards ? ` · ${t.cards} on canvas` : ""}`, at: t.at,
    current: inThread && t.id === current, open: () => { if (open.thread) open.thread(t.id); else { go({ to: null, talk: null }); void post(`/api/threads/${t.id}/open`).catch(() => undefined); } onDone(); },
    remove: () => void del(`/api/threads/${t.id}`).catch(() => undefined),
  });
  for (const t of talks) {
    if (!t.members.every((m) => definition.hatchlings[m])) continue;
    rows[tabOf(t)].push({
      key: t.id, members: t.members, user: t.user, helper: t.kind === "helper", title: t.title ?? names(t.members), sub: day(t.at), at: t.at,
      current: t.kind === "helper" ? nav.to === t.members[0] && !nav.talk : nav.talk === t.id,
      open: () => { if (open.talk) open.talk(t); else if (t.kind === "helper") talkTo(t.members[0]!); else openTalk(t.id); onDone(); },
      remove: t.kind === "helper" ? undefined : () => void del<{ talks: TalkInfo[] }>(`/api/talks/${t.id}`).then((r) => { setState({ talks: r.talks }); if (nav.talk === t.id) go({ talk: null }); }).catch(() => undefined),
    });
  }
  return rows;
}

export function Conversations({ onDone }: { onDone: () => void }) {
  const definition = useStore((s) => s.definition);
  const talks = useStore((s) => s.talks);
  const nav = useStore((s) => s.nav);
  const [tab, setTab] = useState<Tab>(() => tabOf(talks.find((t) => t.id === nav.talk)));
  const [only, setOnly] = useState<string | null>(null);
  const [making, setMaking] = useState<string[] | null>(null);
  const rows = useConversationRows(onDone);
  const shown = (tab: Tab) => rows[tab].filter((r) => !only || r.members.includes(only)).sort((a, b) => (a.at < b.at ? 1 : -1));
  const all = Object.keys(definition.hatchlings).sort((a, b) => (a === "h_first" ? -1 : b === "h_first" ? 1 : 0));
  const start = async () => {
    if (!making || making.length < 2) return;
    const { id } = await post<{ id: string }>("/api/talks", { members: making });
    setMaking(null);
    openTalk(id);
    onDone();
  };

  return (
    <div className="convos">
      {all.length > 1 && (
        <div className="convo-only" role="group" aria-label="Opal & helpers">
          {all.map((id) => <button key={id} type="button" className="convo-face" aria-pressed={only === id} aria-label={hatchlingName(definition, id)} data-tip={hatchlingName(definition, id)} onClick={() => setOnly(only === id ? null : id)}><Face id={id} size={26} /></button>)}
        </div>
      )}
      <div className="convo-tabs" role="tablist">
        {(["you", "hatchlings", "groups"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setMaking(null); }}>
            {t === "you" ? "You" : t === "hatchlings" ? "Opal & helpers" : "Groups"}{shown(t).length > 0 && <small>{shown(t).length}</small>}
          </button>
        ))}
        {tab === "groups" && all.length > 1 && <button type="button" className="egg-icon-button" aria-label="New group" aria-pressed={!!making} onClick={() => setMaking(making ? null : [])}><Icon name="plus" size={15} /></button>}
      </div>
      {making && (
        <div className="convo-make">
          {all.map((id) => { const on = making.includes(id); return <button key={id} type="button" className="convo-face" aria-pressed={on} aria-label={hatchlingName(definition, id)} data-tip={hatchlingName(definition, id)} onClick={() => setMaking(on ? making.filter((m) => m !== id) : [...making, id])}><Face id={id} size={30} /></button>; })}
          <button type="button" className="egg-icon-button" data-tone="accent" aria-label="Start group" disabled={making.length < 2} onClick={() => void start()}><Icon name="check" size={16} /></button>
        </div>
      )}
      <div className="thread-list">
        {shown(tab).map((r) => (
          <div key={r.key} className="thread-row" aria-current={r.current || undefined} data-helper={r.helper || undefined}>
            <button type="button" className="thread-pick convo-pick" onClick={r.open}>
              <span className="convo-who">{r.user && r.members.length > 1 && <span className="convo-you"><Icon name="user" size={13} /></span>}<Faces ids={r.members} size={r.members.length > 1 ? 24 : 28} /></span>
              <span className="convo-text"><span>{r.title}</span><small>{r.sub}</small></span>
            </button>
            {r.remove && <button type="button" className="egg-icon-button" aria-label="Delete conversation" onClick={r.remove}><Icon name="trash-2" size={13} /></button>}
          </div>
        ))}
      </div>
    </div>
  );
}
