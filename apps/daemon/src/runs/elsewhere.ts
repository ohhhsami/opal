// What other work and other conversations hold, for a run that cannot see them (plan/26-several-at-once.md).
// A run beside has a memory of its own, so what other runs did and what was said elsewhere is not in it. This
// tool lets any run look: the work in flight beside it, the work finished here, what is not done yet, and the
// owner's other conversations. Read only.
import type { Bubble, Hatchling } from "@egg/schema";
import { recall } from "../memory/store.ts";
import { readArtifact, savedWork } from "./saved-work.ts";
import { z } from "zod";
import type { Services } from "../services.ts";
import type { EggTool } from "./driver.ts";

// Nothing is cut: the run reads what is there, whole.
const flat = (t: string, _n?: number) => t.replace(/\s+/g, " ").trim();

export function elsewhereTool(s: Services, run: { id: string; talk?: string; thread?: string; hatchling: Hatchling }): EggTool {
  const here = run.talk ?? run.thread ?? s.stage.thread;
  const said = (thread: string) => s.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = 'bubble' AND thread = ? ORDER BY at, rowid", thread)
    .map(row => JSON.parse(row.json) as Bubble).filter(b => !b.mark && (b.text || b.attachments?.length))
    .map(b => {
      const who = b.who === "user" ? "User" : s.talks.name(b.hatchling ?? "h_first");
      const files = (b.attachments ?? []).map(f => `Attachment (read with artifact): ${f.name} (${f.id})`);
      const spoken = b.spokenReply ? `Spoken reply: ${b.spokenReply.text}` : "";
      return [`${who}${b.topic ? ` (${b.topic})` : ""}: ${b.source && b.source !== "chat" ? `[${b.source}] ` : ""}${b.text}`, ...files, spoken].filter(Boolean).join("\n");
    }).join("\n");

  return {
    name: "other_work", readOnly: true, label: () => "looking at other work",
    description: "Look here before answering about work or conversations outside your memory. Call without arguments for your saved work across sessions. Pass artifact for an original file, record body or card. Pass run for its steps and words, or thread for its messages and saved canvas cards." + " Search past decisions and preferences by passing memory with a few topic words. Matches include the original message and canvas reference." + (run.hatchling.kind === "first" ? "" : " You see only what was said to you or about work you did."),
    shape: { memory: z.string().optional(), artifact: z.string().optional(), run: z.string().optional(), thread: z.string().optional() },
    handler: async (a) => {
      if (typeof a.memory === "string") {
        const hits = recall(s.egg.db, a.memory, run.hatchling.kind === "first" ? undefined : run.hatchling.id);
        return hits.length ? JSON.stringify(hits) : "No matching memories. Look up the original thread if needed.";
      }
      if (typeof a.artifact === "string" && a.artifact) return readArtifact(s, run.hatchling, a.artifact, here);
      if (typeof a.run === "string" && a.run) {
        const r = s.runs.get(a.run);
        if (!r || run.hatchling.kind !== "first" && r.hatchling !== run.hatchling.id) return "No such work.";
        const log = s.runs.log(r.id);
        return [`Source: ${r.source ?? "chat"}`, `Asked: ${flat(r.request, 1200)}`, `State: ${r.status}`, r.commit ? `Definition commit: ${r.commit}. Read its files and changes with git in your worktree.` : "", log.steps.length ? `Steps: ${log.steps.join(", ")}` : "", log.text.trim() ? `Its words:\n${log.text.trim()}` : ""].filter(Boolean).join("\n");
      }
      if (typeof a.thread === "string" && a.thread) {
        const known = a.thread === here || (run.hatchling.kind === "first" && s.stage.threads().some(t => t.id === a.thread)) || s.talks.list().some(t => t.id === a.thread && (run.hatchling.kind === "first" || t.members.includes(run.hatchling.id)));
        if (!known) return "No such conversation.";
        const cards = s.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = 'card' AND thread = ? ORDER BY at, rowid", a.thread);
        return [said(a.thread), cards.length ? "Canvas cards:\n" + cards.map(row => row.json).join("\n") : ""].filter(Boolean).join("\n\n") || "Nothing said there yet.";
      }
      const thread = here;
      if (run.hatchling.kind !== "first") return savedWork(s, run.hatchling, run.id, thread);
      const flight = s.runs.running().filter((r) => r.id !== run.id).map((r) => {
        const log = s.runs.log(r.id);
        return `- ${r.id} (${s.talks.name(r.hatchling)}, ${r.status}): ${flat(r.request, 300)}${log.steps.length ? `\n  now: ${log.steps.at(-1)}` : ""}${log.text.trim() ? `\n  its words so far: ${flat(log.text, 400)}` : ""}`;
      });
      const finished = s.egg.db.all<{ id: string; hatchling: string; request: string; status: string }>("SELECT id, hatchling, request, status FROM runs WHERE id != ? AND status IN ('done', 'failed', 'stopped', 'over-budget') ORDER BY started_at DESC", run.id)
        .filter((r) => s.runs.requests.ranIn(r.id, thread))
        .map((r) => { const log = s.runs.log(r.id); return `- ${r.id} (${r.status}): ${flat(r.request, 240)}${log.text.trim() ? `\n  ended saying: ${flat(log.text, 400)}` : ""}`; });
      const open = s.runs.requests.pending(thread).filter((r) => r.run !== run.id).map((r) => `- ${r.title} (${r.status}${r.note ? `, ${r.note.toLowerCase()}` : ""}): ${flat(r.text, 240)}`);
      const others = s.stage.threads().filter(t => t.id !== thread).map(t => `- ${t.id}: ${t.title || "Untitled"} (${t.bubbles} messages, ${t.cards} cards)`);
      return [
        `Current conversation (read with thread): ${thread}`,
        flight.length ? `In flight beside you:\n${flight.join("\n")}` : "Nothing else in flight.",
        finished.length ? `Finished in this conversation, newest first:\n${finished.join("\n")}` : "",
        open.length ? `Not done yet:\n${open.join("\n")}` : "",
        others.length ? `Other conversations (read one with thread):\n${others.join("\n")}` : "",
        s.growth.commentsFor(),
        "Read one piece of work in full with run.",
      ].filter(Boolean).join("\n\n");
    },
  };
}
