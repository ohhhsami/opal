import { post } from "../api.ts";
import { getState, go, toast, useStore } from "../state.ts";
import { loadStage } from "../sync.ts";

async function openBoard(thread: string, card?: string) {
  try {
    await post(`/api/threads/${encodeURIComponent(thread)}/open`);
    await loadStage();
    if (getState().thread !== thread) return;
    go({ to: null, talk: null, chat: false, stage: "open", canvasTarget: card });
  } catch (e) { toast((e as Error).message); }
}

export function Handoff({ compact = false }: { compact?: boolean }) {
  const handoff = useStore(s => s.handoff);
  if (!handoff) return null;
  const previous = <button type="button" className="egg-bare" onClick={() => void openBoard(handoff.previous)}>Previous canvas</button>;
  if (compact) return previous;
  return <div className="bubble" data-who="hatchling">
    <span className="bubble-topic">Handoff</span>{handoff.summary}
    <div className="handoff-links">{previous}{handoff.cards.map(c =>
      <button type="button" className="egg-bare" key={c.id} onClick={() => void openBoard(c.thread, c.id)}>{c.title}</button>)}</div>
  </div>;
}
