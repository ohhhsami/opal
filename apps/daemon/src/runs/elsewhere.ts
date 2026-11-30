// What other work and other conversations hold, for a run that cannot see them (plan/26-several-at-once.md).
// A run beside has a memory of its own, so what other runs did and what was said elsewhere is not in it. This
// tool lets any run look: the work in flight beside it, the work finished here, what is not done yet, and the
// owner's other conversations. Read only.
import { z } from "zod";
import type { Services } from "../services.ts";
import type { EggTool } from "./driver.ts";

// Nothing is cut: the run reads what is there, whole.
const flat = (t: string, _n?: number) => t.replace(/\s+/g, " ").trim();

export function elsewhereTool(s: Services, run: { id: string; talk?: string }): EggTool {
  const here = () => run.talk ?? s.stage.thread;
  const said = (thread: string, n: number) => s.egg.db.all<{ json: string }>("SELECT json FROM stage WHERE kind = 'bubble' AND thread = ? ORDER BY at DESC, rowid DESC LIMIT ?", thread, n < 0 ? -1 : n)
    .map((r) => JSON.parse(r.json) as { who: string; hatchling?: string; text: string; mark?: string; topic?: string }).reverse().filter((b) => !b.mark && b.text)
    .map((b) => `${b.who === "user" ? "User" : s.talks.name(b.hatchling ?? "h_first")}${b.topic ? ` (${b.topic})` : ""}: ${flat(b.text, 400)}`).join("\n");

  return {
    name: "other_work", readOnly: true, label: () => "looking at other work",
    description: "Read what other work and other conversations hold. Your memory has only your own work: use this before you answer about, build on, or ask the user again for anything another run did or another conversation said. No arguments: the work in flight beside you, the work finished here, what is not done yet, and the other conversations. run: one piece of work in full, its steps and its words. thread: one conversation, whole.",
    shape: { run: z.string().optional(), thread: z.string().optional() },
    handler: async (a) => {
      if (typeof a.run === "string" && a.run) {
        const r = s.runs.get(a.run);
        if (!r) return "No such work.";
        const log = s.runs.log(r.id);
        return [`Asked: ${flat(r.request, 1200)}`, `State: ${r.status}`, log.steps.length ? `Steps: ${log.steps.join(", ")}` : "", log.text.trim() ? `Its words:\n${log.text.trim()}` : ""].filter(Boolean).join("\n");
      }
      if (typeof a.thread === "string" && a.thread) {
        const known = a.thread === here() || s.stage.threads().some((t) => t.id === a.thread) || s.talks.list().some((t) => t.id === a.thread);
        if (!known) return "No such conversation.";
        return said(a.thread, -1) || "Nothing said there yet.";
      }
      const thread = here();
      const flight = s.runs.running().filter((r) => r.id !== run.id).map((r) => {
        const log = s.runs.log(r.id);
        return `- ${r.id} (${s.talks.name(r.hatchling)}, ${r.status}): ${flat(r.request, 300)}${log.steps.length ? `\n  now: ${log.steps.at(-1)}` : ""}${log.text.trim() ? `\n  its words so far: ${flat(log.text, 400)}` : ""}`;
      });
      const finished = s.egg.db.all<{ id: string; hatchling: string; request: string; status: string }>("SELECT id, hatchling, request, status FROM runs WHERE id != ? AND status IN ('done', 'failed', 'stopped', 'over-budget') ORDER BY started_at DESC", run.id)
        .filter((r) => s.runs.requests.ranIn(r.id, thread))
        .map((r) => { const log = s.runs.log(r.id); return `- ${r.id} (${r.status}): ${flat(r.request, 240)}${log.text.trim() ? `\n  ended saying: ${flat(log.text, 400)}` : ""}`; });
      const open = s.runs.requests.pending(thread).filter((r) => r.run !== run.id).map((r) => `- ${r.title} (${r.status}${r.note ? `, ${r.note.toLowerCase()}` : ""}): ${flat(r.text, 240)}`);
      const others = s.stage.threads().filter((t) => t.id !== thread).map((t) => `- ${t.id}: ${t.title || "Untitled"} (${t.bubbles} messages)`);
      return [
        flight.length ? `In flight beside you:\n${flight.join("\n")}` : "Nothing else in flight.",
        finished.length ? `Finished in this conversation, newest first:\n${finished.join("\n")}` : "",
        open.length ? `Not done yet:\n${open.join("\n")}` : "",
        others.length ? `Other conversations (read one with thread):\n${others.join("\n")}` : "",
        "Read one piece of work in full with run.",
      ].filter(Boolean).join("\n\n");
    },
  };
}
