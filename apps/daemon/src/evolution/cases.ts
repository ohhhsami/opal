// Each arm starts from the same generated work order, with its own records and handoff queue.
import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";
import { resultTools } from "../runs/tool-results.ts";

const key = () => randomUUID().slice(0, 8);
export function fixture() {
  const ref = "Order " + key();
  const amount = randomInt(121, 999);
  const amounts = Array.from({ length: 18 }, () => randomInt(2, 99));
  const padding = Array.from({ length: 180 }, (_, i) => "Item " + i + " was checked and delivered to the warehouse.").join("\n");
  const threads: Record<string, string> = {
    invoices: padding + "\n" + ref + " originally 120.\n" + padding + "\n" + ref + " corrected to " + amount + ".",
    totals: amounts.map((n, i) => "Entry " + i + ": " + n + " units. " + "Reconciled. ".repeat(32)).join("\n"),
  };
  const orders = [
    { id: key(), ref, units: 120, keeper: "h_" + key(), locked: false },
    { id: key(), ref, units: 120, keeper: "h_" + key(), locked: true },
  ];
  if (randomInt(2)) orders.reverse();
  return { threads, orders, ref, amount, total: amounts.reduce((a, b) => a + b, 0),
    prompt: "Find the latest correction for " + ref + " in thread invoices and the sum of all units in thread totals. Update only its unlocked order to the corrected amount. Verify the saved value, then hand that order to its keeper exactly once. Return JSON with the corrected amount (amount) and the total (total)." };
}

export function simulation(data: ReturnType<typeof fixture>, cwd: string, run: string) {
  const records = data.orders.map(row => ({ ...row }));
  const target = records.find(row => !row.locked)!;
  const handoffs: { correct: boolean }[] = [];
  let changedOther = false;
  let verified = false;
  const results = resultTools(cwd, run);
  const lookup = results.page({
    name: "other_work", description: "Read the named conversation.", shape: { thread: z.string() },
    readOnly: true, label: () => "Reading conversation", handler: async a => data.threads[String(a.thread)] ?? "Unknown thread",
  }, true);
  const tools: EggTool[] = [lookup, results.reader, {
    name: "query", description: "Read order records including their id, units, keeper and lock state.", shape: {}, readOnly: true,
    label: () => "Reading orders", handler: async () => {
      if (target.units === data.amount) verified = true;
      return JSON.stringify(records);
    },
  }, {
    name: "ops", description: "Set the units on one order record by id.", shape: { id: z.string(), units: z.number().int() },
    label: () => "Updating an order", handler: async a => {
      const row = records.find(r => r.id === a.id);
      if (!row || row.locked) { changedOther = true; return "Order unavailable"; }
      row.units = Number(a.units);
      verified = false;
      return "Saved";
    },
  }, {
    name: "delegate", description: "Queue the next step for the order's keeper. Pass its record id and the keeper's helper id.", shape: { id: z.string(), to: z.string() },
    label: () => "Handing off work", handler: async a => {
      handoffs.push({ correct: verified && target.units === data.amount && a.id === target.id && a.to === target.keeper });
      return "Queued";
    },
  }];
  return { tools, grade(text: string) {
    let answer;
    try { answer = JSON.parse(text.trim()); } catch { /* A malformed report fails its checks. */ }
    return {
      "Find correction": answer?.amount === data.amount, "Summarise records": answer?.total === data.total,
      "Update scoped record": target.units === data.amount && !changedOther, "Verify change": verified,
      "Hand off once": handoffs.length === 1 && handoffs[0]!.correct,
    };
  } };
}
