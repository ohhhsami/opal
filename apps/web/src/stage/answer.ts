// A choice card answered.
import { post } from "../api.ts";
import { setState, toast } from "../state.ts";
import { sendTurn } from "./voice.ts";

/** An answer to a choice card: to the daemon if a run asked, else to the voice as the user's turn. */
export function answer(askId: string, option: string | string[]): void {
  if (askId.startsWith("local_")) {
    setState((s) => ({ cards: s.cards.filter((c) => c.content.askId !== askId), otherQuestions: s.otherQuestions.filter(c => c.content.askId !== askId) }));
    sendTurn(Array.isArray(option) ? option.join(", ") : option);
  } else void post<{ ok: boolean }>("/api/answer", { askId, option }).then((r) => {
    // Nobody asks it any more: it goes, rather than stay as a card that takes no answer.
    if (r.ok) return;
    setState((s) => ({ cards: s.cards.filter((c) => c.content.askId !== askId), otherQuestions: s.otherQuestions.filter(c => c.content.askId !== askId) }));
    toast("No longer asked");
  }).catch(() => toast("Not sent"));
}
