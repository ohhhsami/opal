// The hatchling's way to make a creature (plan/37-creatures.md): a body for itself or another hatchling, or the
// owner's own figure in the world. It writes a document; the owner sees it on a turntable and keeps it, or asks
// for changes in the same thread. Each proposed body is checked against the design before it reaches the owner.
import { clampCreature, CREATURE_MOVES, type CreatureDoc, MANNER_MAX, NO_PERSONALITY, PERSONALITIES, VOICE_TONES } from "@egg/schema";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { ownApi } from "../http/self.ts";
import { creatureReview } from "./review.ts";
import { setManner, setPersonality, setTone } from "../hatchlings/character.ts";
import { madePath } from "../make/keep.ts";
import type { EggTool } from "../runs/driver.ts";
import type { RunContext } from "../runs/tools.ts";
import type { Services } from "../services.ts";

const ACTIONS = ["list", "read", "write", "voice", "personality", "remove"] as const;
type Action = (typeof ACTIONS)[number];
const LABELS: Record<Action, string> = { list: "looking at creatures", read: "looking at a creature", write: "making a creature", voice: "choosing a voice", personality: "choosing a personality", remove: "removing a creature" };

export const CREATURE_TOOL_SAYS = `Makes creatures: a body for a helper, or the owner's own figure in the world. Only when the owner asked. Load the make-a-creature skill first: it has the document format and the two looks. Compare the returned views with the owner’s request and selected idea. Rewrite the same draft if the anatomy or markings are missing. action: list (the creatures kept in this workspace, and drafts on the turntable). read {id}: a kept one or a draft, as JSON. write {document | file, for: hatchling|me, hatchling?, draft?, id?}: checks the candidate against the design before publishing a draft on the turntable. If asked to revise, correct the document and write again. When updating an existing draft, reuse its id. for hatchling: whose body (its id; yours when left out). for me: the owner's figure in the world. id: a kept creature you are changing. The owner presses Keep: you never keep it. voice {tone, hatchling?}: the voice the owner picked for a helper (${VOICE_TONES.join(", ")}); yours when no helper is named. personality {personality, hatchling?}: how a helper or Opal comes across, when the owner asked: ${PERSONALITIES.map((p) => p.id).join(", ")}, ${NO_PERSONALITY} for none, or fitted for the one that goes with its body. Its voice follows. personality {words, hatchling?}: how it talks in the owner's own words, in place of the manner its personality has, when the owner described it; empty words go back to the personality's. remove {id}: only when the owner asked. Moves every creature has: ${CREATURE_MOVES.join(", ")}.`;

const said = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const pretty = ({ thumbnail: _thumbnail, ...doc }: CreatureDoc): string => JSON.stringify(doc, null, 1);

export function creatureTool(s: Services, run: RunContext): EggTool {
  const acts: Record<Action, EggTool["handler"]> = {
    list: async () => {
      const kept = s.creatures.list().map((d) => `${d.id} "${d.name || "unnamed"}"${d.open ? ", open" : ""}${Object.values(s.egg.definition.hatchlings).filter((h) => h.species === `own:${d.id}`).map((h) => `, worn by ${h.id}`).join("")}`);
      const drafts = s.creatures.pending().map((d) => `draft ${d.id} "${d.doc.name || "unnamed"}" for ${d.for === "me" ? "the owner" : d.hatchling ?? "a helper"}`);
      return [...kept, ...drafts].join("\n") || "No creatures yet.";
    },
    read: async (a) => {
      const id = said(a.id);
      const doc = s.egg.definition.creatures[id] ?? s.creatures.pending().find((d) => d.id === id)?.doc;
      return doc ? pretty(doc) : "Not done. No such creature: list shows them.";
    },
    write: async (a, showImage) => {
      let doc: unknown = a.document;
      if (said(a.file)) {
        const path = run.cwd ? madePath(said(a.file), run.cwd) : null;
        if (!path) return "Not done. The file must be in your working folder.";
        try { doc = JSON.parse(readFileSync(path, "utf8")); } catch (e) { return `Not done. ${said(a.file)} is not JSON: ${(e as Error).message}`; }
      }
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) return "Not done. Give the whole document, or the file it is in.";
      const whose = a.for === "me" ? "me" : "hatchling";
      const hatchling = whose === "hatchling" ? said(a.hatchling) || run.hatchling.id : undefined;
      if (hatchling && !s.egg.definition.hatchlings[hatchling]) return `Not done. No assistant ${hatchling}.`;
      if (hatchling && s.egg.definition.hatchlings[hatchling]!.kind === "first") return "Not done. Opal has no body. Give `hatchling` the helper it is for, or `for: \"me\"` for the owner.";
      const keepId = said(a.id);
      if (keepId && !s.egg.definition.creatures[keepId] && whose === "hatchling") return "Not done. No kept creature with that id.";
      const id = said(a.draft);
      const previous = id ? s.creatures.pending().find(d => d.id === id) : undefined;
      if (id && !previous) return "Not done. That draft has left the turntable.";
      const candidate = clampCreature(doc);
      delete candidate.doc.thumbnail;
      const look = candidate.doc.look;
      const drawnWithoutSolids = look.bare && (look.flats.length || look.swarms?.length || look.blobs?.length || look.hair?.length);
      if (candidate.fallbackBody && !drawnWithoutSolids) return "Not done. No usable body geometry. Write the requested silhouette using body solids or head.parts.";
      if (!run.checkCreature) return "Not done. The design review is unavailable.";
      const base = ownApi()?.base;
      const picture = base ? await creatureReview(base, candidate.doc).catch(() => undefined) : undefined;
      const review = await run.checkCreature(candidate.doc, picture);
      if (picture) showImage?.(picture);
      if (!review.matches) return `Revise before showing the owner. ${review.feedback} Write the corrected document again.`;
      if (previous && !s.creatures.pending().includes(previous)) return "Not done. The draft changed during review. Read the current draft before editing.";
      return s.creatures.publish(candidate, { for: whose, hatchling, draft: id || undefined, keepId: keepId || undefined }).text;
    },
    voice: async (a) => {
      const h = s.egg.definition.hatchlings[said(a.hatchling) || run.hatchling.id];
      if (!h) return "Not done. No such helper.";
      if (h.kind === "first") return "Not done. Opal speaks plainly and has no voice to choose. Give `hatchling` the helper it is for.";
      return setTone(s, h, said(a.tone));
    },
    personality: async (a) => {
      const h = s.egg.definition.hatchlings[said(a.hatchling) || run.hatchling.id];
      if (!h) return "Not done. No such helper.";
      const to = said(a.personality);
      const words = typeof a.words === "string" ? a.words : null;
      if (words === null) return setPersonality(s, h, to === "fitted" ? "" : to);
      // Its own words, with or without a new personality under them.
      if (to) await setPersonality(s, h, to === "fitted" ? "" : to);
      return setManner(s, s.egg.definition.hatchlings[h.id] ?? h, words);
    },
    remove: async (a) => {
      await s.creatures.remove(said(a.id));
      return "Removed.";
    },
  };
  return {
    name: "creature", label: (a) => LABELS[a.action as Action] ?? "making a creature",
    description: CREATURE_TOOL_SAYS,
    shape: {
      action: z.enum(ACTIONS), id: z.string().max(40).optional(), draft: z.string().max(40).optional(), for: z.enum(["hatchling", "me"]).optional(),
      hatchling: z.string().max(40).optional(), tone: z.string().max(20).optional(), personality: z.string().max(24).optional(), words: z.string().max(MANNER_MAX).optional(), document: z.record(z.string(), z.unknown()).optional(), file: z.string().max(1000).optional(),
    },
    handler: async (a, showImage) => {
      const action = a.action as Action;
      if (!acts[action]) return `Not done. action is one of ${ACTIONS.join(", ")}.`;
      try { return await acts[action](a, showImage); } catch (e) { return `Not done. ${(e as Error).message}`; }
    },
  };
}
