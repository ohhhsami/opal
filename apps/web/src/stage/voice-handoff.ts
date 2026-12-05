import type { Definition } from "@egg/schema";
import { named, nameOf } from "./floor.ts";

type VoiceRequest = { text: string; screen?: string; refs?: string[]; goal?: boolean };
type Offer = { target: string; request: VoiceRequest; line: string };
const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function voiceHandoff() {
  let pending: Offer | null = null;
  return {
    pending: () => !!pending,
    invitation: () => pending?.line,
    clear() { pending = null; },
    offer(def: Definition, from: string, target: string, request: VoiceRequest) {
      if (!Object.hasOwn(def.hatchlings, from) || !Object.hasOwn(def.hatchlings, target) || from === target || from === "h_first" || !request.text.trim()) return null;
      const me = nameOf(def, from), next = nameOf(def, target);
      const line = target === "h_first"
        ? `It’s ${me}. Opal can help with that. Want me to tell Opal and switch you back?`
        : `It’s ${me}. That sounds like one for ${next}. You can also go back to Opal. Want me to tell ${next} and switch you over?`;
      pending = { target, request, line };
      return line;
    },
    answer(text: string, def: Definition) {
      const offer = pending;
      pending = null;
      if (!offer) return null;
      const said = clean(text);
      // A refusal may redirect ("no, back to Opal"), but "no Budget" alone is not consent.
      const direction = said.replace(/^(?:(?:yes|yeah|sure|okay|please) )+/, "")
        .replace(/^(?:no|nope) (?=(?:back|switch|talk|go|take) )/, "")
        .replace(/ (?:please|instead)$/, "");
      const call = named(direction, def);
      let to: string | null = null;
      if (/^(?:(?:go |switch |take me |talk )?(?:back )?to )?opal$/.test(direction)) to = "h_first";
      else if (call && !call.rest && [offer.target, "h_first"].includes(call.hatchling)) to = call.hatchling;
      else if (/^(?:yes|yeah|yep|yup|sure|ok|okay|please do|go ahead|do it|switch me over)(?: (?:please|go ahead|do it|switch|switch me over|tell them|that would be great))?$/.test(said)) to = offer.target;
      if (to && Object.hasOwn(def.hatchlings, to)) return { to, request: offer.request };
      if (to || /^(?:(?:no|nope)(?: thanks| thank you| stay here)?|stay here|not now|cancel|never mind)(?: please)?$/.test(said)) return { to: null };
      return null;
    },
  };
}
