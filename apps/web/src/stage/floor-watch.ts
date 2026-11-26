// When the floor goes to a hatchling that was waiting, it says what it held and shows what it wanted to show.
import type { Bubble } from "@egg/schema";
import { get } from "../api.ts";
import { getState, setState, watchState } from "../state.ts";
import { follow } from "./canvas-store.ts";
import { floor } from "./floor.ts";
import { sayHeld } from "./voice.ts";

let last: string | null = "h_first";

/** A helper's conversation is kept while it has the floor, so its words show above the line with the thread shut. */
function keep(hatchling: string): void {
  const id = `w.${hatchling}`;
  void get<{ bubbles: Bubble[] }>(`/api/talks/${id}`).then((r) => setState((s) => {
    const known = new Set(r.bubbles.map((b) => b.id));
    return { talkBubbles: { ...s.talkBubbles, [id]: [...r.bubbles, ...(s.talkBubbles[id] ?? []).filter((b) => !known.has(b.id))].slice(-80) } };
  })).catch(() => undefined);
}

watchState(() => {
  const now = floor();
  if (now !== last) { last = now; if (now && now !== "h_first") keep(now); }
  const held = now ? getState().raised[now] : undefined;
  if (!now || !held) return;
  setState((s) => { const { [now]: _, ...rest } = s.raised; return { raised: rest }; });
  // After everything else has seen the floor move: the voice lets go of the one before, then says this.
  queueMicrotask(() => {
    sayHeld(held.said);
    if (held.card && getState().cards.some((c) => c.id === held.card)) { setState((s) => ({ nav: { ...s.nav, stage: "open" } })); follow(held.card); }
  });
});
