import { heartbeatRows, type ConnectionsState } from "@egg/schema";
import type { Services } from "../services.ts";
import { appFacts, rankAppFact, type AppFact } from "./heartbeat-app-facts.ts";

type CatalogApp = "github" | "linear";

export async function catalogHeartbeatApps(s: Services) {
  if (!s.reach.begun) return [];
  const { connections, heartbeat } = await s.reach.call<ConnectionsState & { heartbeat?: true }>("GET", "/connections?heartbeat=1");
  return connections.flatMap(c => {
    const app = c.slug;
    if (app !== "github" && app !== "linear") return [];
    if (c.state !== "on" || c.how === "address") return [];
    // Older workers ignore the account stamp on action calls.
    if (!heartbeat) throw new Error("Update the cloud for Heartbeat apps");
    return [{ app: app as CatalogApp, name: c.name, stamp: c.at }];
  });
}

function linearFacts(data: string, now: Date, priorities: string[]): AppFact[] {
  const results: AppFact[] = [];
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = [tomorrow.getFullYear(), String(tomorrow.getMonth() + 1).padStart(2, "0"), String(tomorrow.getDate()).padStart(2, "0")].join("-");
  for (const issue of heartbeatRows(JSON.parse(data), "issues")) {
    if (issue.completedAt || issue.canceledAt || typeof issue.title !== "string" || typeof issue.url !== "string") continue;
    const id = typeof issue.identifier === "string" ? issue.identifier.trim() : "";
    const base = /^https:\/\/linear\.app\/([\w-]+)\/issue\/([a-z][\w]*-\d+)(?:\/|$)/i.exec(issue.url);
    if (!base || base[2].toLowerCase() !== id.toLowerCase()) continue;
    const due = typeof issue.dueDate === "string" && /^\d{4}-\d\d-\d\d$/.test(issue.dueDate) ? issue.dueDate : "";
    const urgent = issue.priority === 1;
    const dueSoon = Boolean(due && due <= day);
    const title = issue.title.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 120);
    if (!title) continue;
    const ranked = rankAppFact({
      title: urgent ? "Urgent Linear issue" : dueSoon ? "Linear issue due" : "Assigned Linear issue",
      detail: [id, title, due && "due " + due].filter(Boolean).join(" · "),
      url: "https://linear.app/" + base[1] + "/issue/" + base[2],
      score: urgent ? 5 : dueSoon ? 4 : 0,
    }, "tasks", priorities);
    if (ranked) results.push(ranked);
  }
  return results;
}

export async function catalogHeartbeatFacts(s: Services, app: CatalogApp, now: Date, priorities: string[], active: () => boolean, stamp: string): Promise<AppFact[]> {
  const tool = app === "github" ? "list_notifications" : "list_issues";
  const action = app + "." + tool;
  const listed = await s.sources.actions(app, tool);
  if (!listed.some(a => a.action === action && a.app === app && a.reads) || !active()) return [];
  const args = app === "github"
    ? { filter: "only_participating", since: new Date(+now - 86_400_000).toISOString(), perPage: 8 }
    : { assignee: "me", state: "started", includeArchived: false, limit: 8, orderBy: "updatedAt" };
  const result = await s.sources.run(action, args, app, stamp);
  if (!result.ok || !active()) return [];
  return app === "github" ? appFacts("github", result.data, now, priorities) : linearFacts(result.data, now, priorities);
}
