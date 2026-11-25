// A helper's own conversation. It is not a thread: a helper keeps one memory, so it has one conversation,
// and nothing said in it reaches the first hatchling's threads or canvas.
import { Icon, StageGlyph } from "@egg/blocks";
import type { Bubble } from "@egg/schema";
import { useEffect, useRef } from "react";
import { get } from "../api.ts";
import { go, setState, useStore } from "../state.ts";

const NONE: Bubble[] = [];

export function HelperThread({ id }: { id: string }) {
  const name = useStore((s) => s.definition.hatchlings[id]?.name ?? "Hatchling");
  const stage = useStore((s) => s.growth[id]?.stage ?? "hatched");
  const running = useStore((s) => s.running[id]);
  const bubbles = useStore((s) => s.talk[id] ?? NONE);
  const live = useStore((s) => s.live[id] ?? "");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void get<{ bubbles: Bubble[] }>(`/api/talk/${id}`).then((r) => setState((s) => ({ talk: { ...s.talk, [id]: r.bubbles } }))).catch(() => undefined);
  }, [id]);
  const draft = live.replace(/```[\s\S]*$/, "").split(/(?<=[.!?])\s/).slice(0, 2).join(" ").slice(0, 160);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [bubbles.length, draft]);
  const busy = running === "running" || running === "checking";
  return (
    <div className="thread egg-surface" data-egg-panel data-helper={id}>
      <header className="thread-head">
        <span className="presence" data-busy={busy || undefined}><StageGlyph stage={stage} size={22} /></span>
        <span className="thread-title"><span>{name}</span></span>
        <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => go({ chat: false })}><Icon name="x" size={15} /></button>
      </header>
      <div className="bubbles">
        {bubbles.slice(-40).map((b) => b.mark === "compacted"
          ? <div key={b.id} className="thread-mark"><span>Earlier part summarised</span></div>
          : <div key={b.id} className="bubble" data-who={b.who}>{b.text}</div>)}
        {draft && <div className="bubble" data-who="hatchling" data-draft>{draft}</div>}
        <div ref={end} />
      </div>
    </div>
  );
}
