// A hatchling's routine, in the owner's words: when it runs, what it does each time, and what wakes it.
import type { Hatchling, Watch } from "./hatchling.ts";

const DAYS: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

export function scheduleText(schedule: string): string {
  if (schedule === "manual") return "When asked";
  if (schedule === "after-build") return "After each build";
  if (schedule === "hourly") return "Every hour";
  let m = /^daily (\d{2}:\d{2})$/.exec(schedule);
  if (m) return `Every day, ${m[1]}`;
  m = /^weekly (\w{3}) (\d{2}:\d{2})$/.exec(schedule);
  if (m) return `Every ${DAYS[m[1]!] ?? m[1]}, ${m[2]}`;
  return schedule;
}

/** What one run does, step by step. The cloud adds the steps that need a computer and the internet. */
export function stepsOf(h: Pick<Hatchling, "kind" | "runs">): string[] {
  const cloud = h.runs === "cloud+local";
  switch (h.kind) {
    case "keeper": return ["Tidy duplicates and stray values", "Study how the module is used", ...(cloud ? ["Research outside facts and ideas"] : []), "Offer one thing that would be better"];
    case "tidier": return ["Find duplicates and stray values", "Fix small ones", "Propose merges and removals"];
    case "analyst": return ["Study the data and its use", "Propose one better page"];
    case "reviewer": return ["Score each module and hatchling", "Suggest growth paths"];
    case "researcher": return ["Research its topic", "Bring findings with sources"];
    case "grounder": return ["Check facts against sources", "Propose corrections"];
    default: return ["Talk with you", "Plan and build the app"];
  }
}

export function watchText(w: Watch, collectionName: (id: string) => string): string {
  return w.kind === "records" ? `${w.collections.map(collectionName).join(", ") || "Its records"} change` : `Webhook: ${w.name}`;
}

/** The secret part of a webhook's address: an HMAC of "id/watch" keyed with the cloud token. Same in the app and the worker. */
export async function hookSig(token: string, hatchling: string, watch: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(token), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${hatchling}/${watch}`)));
  return Array.from(mac.slice(0, 20), (b) => b.toString(16).padStart(2, "0")).join("");
}
