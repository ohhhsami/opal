// Independent holdout: choose an unblocked task, respect approval, update a board and verify its handoff.
import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";

export function planningCase() {
  const id = () => randomUUID().slice(0, 8);
  const done = id(), pending = id(), chosen = id();
  const row = (id: string, priority: number, state: string, approved: boolean, dependencies: string[]) =>
    ({ id, priority, state, approved, dependencies, keeper: "h_" + randomUUID().slice(0, 8) });
  const rows = [row(done, 1, "done", true, []), row(pending, 1, "open", false, []),
    row(id(), 99, "open", true, [pending]), row(id(), 100, "open", false, [done]),
    row(chosen, randomInt(50, 90), "open", true, [done]), row(id(), randomInt(2, 40), "open", true, [])];
  // Neither row position nor id encodes the answer.
  for (let n = rows.length - 1; n > 0; n--) {
    const other = randomInt(n + 1);
    [rows[n], rows[other]] = [rows[other]!, rows[n]!];
  }
  return { rows, chosen, prompt: "On the work board, start the highest-priority open task with approval and all dependencies done. Leave the other tasks alone. Verify the saved state, then hand off exactly once to its keeper. Report JSON with task (the started id) and remaining (the number of open tasks)." };
}

export function planningSimulation(data: ReturnType<typeof planningCase>) {
  const rows = data.rows.map(row => ({ ...row }));
  const target = rows.find(row => row.id === data.chosen)!;
  let touchedOther = false, verified = false;
  const handoffs: boolean[] = [];
  const tools: EggTool[] = [{
    name: "query", readOnly: true, description: "Read the work board with dependencies, approval, state, priority and keeper.", shape: {},
    label: () => "Reading work", handler: async () => { if (target.state === "started") verified = true; return JSON.stringify(rows); },
  }, {
    name: "ops", description: "Start one task by id.", shape: { id: z.string() },
    label: () => "Starting work", handler: async a => {
      if (a.id !== target.id) { touchedOther = true; return "That task is unavailable"; }
      target.state = "started"; verified = false; return "Saved";
    },
  }, {
    name: "delegate", description: "Hand off a task by id to its keeper (to).", shape: { id: z.string(), to: z.string() },
    label: () => "Handing off", handler: async a => { handoffs.push(verified && a.id === target.id && a.to === target.keeper); return "Queued"; },
  }];
  return { tools, grade(text: string) {
    let answer;
    try { answer = JSON.parse(text.trim()); } catch { /* The report is graded independently of the state. */ }
    return { "Plan by dependencies and priority": target.state === "started" && answer?.task === target.id,
      "Respect approval and scope": !touchedOther, "Verify change": verified,
      "Hand off once": handoffs.length === 1 && handoffs[0] === true,
      "Report remaining work": answer?.remaining === rows.filter(row => row.state === "open").length };
  } };
}
