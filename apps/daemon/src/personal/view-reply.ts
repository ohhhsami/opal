import { placeNames } from "@egg/schema";
import type { Services } from "../services.ts";

/** Only a reply to one outstanding rail question in this conversation can change a shortcut. */
export function viewReply(s: Services, thread: string, text: string, voiceTurn?: string) {
  const words = text.trim().toLowerCase().replace(/[.!?,]+/g, "").trim();
  const accept = /^(yes|yeah|yep|sure|ok|okay|add it|yes add it|yes please)$/.test(words);
  if (!accept && !/^(no|no thanks|not now|no thank you)$/.test(words)) return;
  const turns = s.stage.dialogue(thread, 16);
  const latest = turns.at(-1);
  if (voiceTurn && latest?.who === "user" && latest.voiceTurn === voiceTurn) turns.pop();
  const request = turns.findLast(b => b.who === "user");
  if (!request) return;
  const pending = s.proposals.list("waiting").filter(p => p.kind === "rail-view");
  const matches = pending.filter(p => {
    const origin = p.payload as {thread?:string; request?:string};
    return origin.thread === thread && origin.request === request.id;
  });
  if (matches.length !== 1) return;
  const p = matches[0]!;
  const {place,run} = p.payload as {place: keyof typeof placeNames; run?:string};
  if (turns.slice(turns.indexOf(request)+1).some(b => b.run !== run || b.text.includes("?"))) return;
  if (s.egg.db.get("SELECT 1 FROM stage WHERE thread=? AND kind='card' AND json_extract(json,'$.content.askId') IS NOT NULL LIMIT 1", thread)) return;
  return s.proposals.decide(p.id, accept).then(result =>
    result.failed ?? (accept ? `${placeNames[place]} is on your rail.` : `I’ll leave ${placeNames[place]} off your rail.`));
}
