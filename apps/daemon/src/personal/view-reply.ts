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
  const afterRequest = turns.slice(turns.findLastIndex(b => b.who === "user") + 1);
  const offers = afterRequest.filter(b => b.personalView && b.text.endsWith("?"));
  if (offers.length !== 1) return;
  const offer = offers[0]!;
  const place = offer.personalView!;
  if (afterRequest.slice(afterRequest.indexOf(offer) + 1).some(b =>
    b.run !== offer.run || (b.text.includes("?") && b.text.trim().toLowerCase() !== offer.text.toLowerCase()))) return;
  if (s.egg.db.get("SELECT 1 FROM stage WHERE thread=? AND kind='card' AND json_extract(json,'$.content.askId') IS NOT NULL LIMIT 1", thread) || s.egg.db.get("SELECT 1 FROM personal_state WHERE key=? AND facet IN ('pin','declined-view')", place)) return;
  s.personal.pin(place, accept);
  return accept ? `${placeNames[place]} is on your rail.` : `I’ll leave ${placeNames[place]} off your rail.`;
}
