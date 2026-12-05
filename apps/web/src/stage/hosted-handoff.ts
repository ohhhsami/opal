import { post } from "../api.ts";
import { getState } from "../state.ts";
import { floor, nameOf } from "./floor.ts";
import { runTool } from "./tools.ts";
import type { voiceHandoff } from "./voice-handoff.ts";

export function hostedHandoff(handoff: ReturnType<typeof voiceHandoff>, giveFloor: (to: string) => void, screen: () => string) {
  let afterOffer = "";
  let answered = false;
  /** The live voice spots the mismatch. Only words actually heard after its offer may transfer the request. */
  async function tool(name: string, raw: unknown): Promise<unknown> {
    const a = (raw ?? {}) as Record<string, unknown>;
    const d = getState().definition;
    if (answered) return { handled: true, instruction: "Wait for another user turn." };
    if (handoff.pending()) {
      if (!afterOffer.trim()) return { waiting: true, instruction: "Wait for the owner’s spoken answer." };
      const answer = handoff.answer(afterOffer, d);
      afterOffer = "";
      if (answer) answered = true;
      if (answer?.to && answer.request) {
        giveFloor(answer.to);
        await post("/api/thinker", { task: answer.request.text, refs: answer.request.refs, screen: answer.request.screen, goal: answer.request.goal, hatchling: answer.to });
        return { name: nameOf(d, answer.to), instruction: "Say who is speaking. The original request has been passed along." };
      }
      if (answer) return { stayed: true, name: nameOf(d, floor() ?? "h_first") };
      if (name === "answer_handoff") return { stayed: true, instruction: "Handle the new words normally with the current helper." };
    }
    if (name === "offer_handoff") {
      const from = floor();
      if (!from) return { offered: false };
      afterOffer = "";
      const say = handoff.offer(d, from, String(a.target), {
        text: String(a.request ?? ""), screen: screen(), refs: Array.isArray(a.refs) ? a.refs.filter((r): r is string => typeof r === "string") : [], goal: a.goal === true,
      });
      return say ? { say, instruction: "Read the invitation aloud and wait for a separate reply. No work has started." } : { offered: false };
    }
    if (name === "answer_handoff") return { pending: false };
    return runTool(name, raw, name === "ask_thinker" ? screen() : undefined);
  }
  return { tool, heard(delta: string) { answered = false; if (handoff.pending()) afterOffer += delta; } };
}
