// "Remember this": a fact kept now, in the owner's words, instead of waiting for the night pass
// (plan/17-conversation.md, Overnight handoff). It lands in the same memories the Memory page lists.
import { stripEmoji, type Hatchling } from "@egg/schema";
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";
import type { Services } from "../services.ts";
import { keep, subjectKey } from "./store.ts";

export function rememberTool(s: Services, run: { talk?: string; thread?: string; hatchling: Hatchling }): EggTool {
  return {
    name: "remember", label: () => "remembering",
    description: "Only when the user asks you to remember something, or states a lasting preference, decision or correction they want kept. Give a short stable subject (reuse one to correct it) and the fact in the user's words. It is kept now, and the user can see, change or remove it.",
    shape: { subject: z.string().trim().min(1).max(100), fact: z.string().trim().min(1).max(500) },
    handler: async (a) => {
      const subject = subjectKey(stripEmoji(String(a.subject)));
      const fact = stripEmoji(String(a.fact)).trim();
      if (!subject || !fact) return "Nothing to keep.";
      const db = s.egg.db;
      const thread = run.talk ?? run.thread ?? s.stage.thread;
      const bubble = db.get<{ id: string }>(`SELECT id FROM stage WHERE kind='bubble' AND thread=? AND json_extract(json,'$.who')='user'
        ORDER BY at DESC,rowid DESC LIMIT 1`, thread)?.id ?? null;
      keep(db, { subject, fact, thread, bubble, helper: run.hatchling.kind === "first" ? null : run.hatchling.id, by: "said" });
      return "Kept.";
    },
  };
}
