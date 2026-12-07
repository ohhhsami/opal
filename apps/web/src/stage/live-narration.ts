// GPT-Live says what the thinker replied: one sentence per reply, in its own words, and the rest of the reply as
// silent context. Only replies that arrive while their hatchling has the floor. What a hatchling held until it got
// the floor is floor-watch's to say, and a conversation's history, fetched when the floor moves, is never said.
import type { Bubble } from "@egg/schema";
import { getState, watchState } from "../state.ts";
import { narrator } from "./narration.ts";
import { thinkerSaid } from "./voice.ts";

const NONE: Bubble[] = [];

const floorOf = (): string => {
  const s = getState();
  return !s.nav.talk && s.nav.to && s.definition.hatchlings[s.nav.to] ? s.nav.to : "h_first";
};
const saidTo = (who: string): Bubble[] => (who === "h_first" ? getState().bubbles : getState().talkBubbles[`w.${who}`] ?? NONE);

const step = narrator((lead, rest) => thinkerSaid(lead, rest), (text) => thinkerSaid("", text));
watchState(() => { const who = floorOf(); step(who, saidTo(who)); });
