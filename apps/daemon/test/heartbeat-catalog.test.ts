import { describe, expect, it, vi } from "vitest";
import { catalogHeartbeatApps, catalogHeartbeatFacts } from "../src/hatchlings/heartbeat-catalog.ts";
import type { Services } from "../src/services.ts";

const now = new Date("2026-12-13T04:00:00Z");
function service(data: unknown) {
  const actions = vi.fn(async (app: string, tool: string) => [{ app, action: app + "." + tool, reads: true }]);
  const run = vi.fn(async () => ({ ok: true, data: JSON.stringify(data) }));
  const call = vi.fn(async () => ({ heartbeat: true, connections: [
    { slug: "github", name: "GitHub", state: "on", how: "key", at: "first" },
    { slug: "linear", name: "Linear", state: "again", how: "link", at: "second" },
    { slug: "other", state: "on", how: "address" },
  ] }));
  const s = { sources: { run, actions }, reach: { begun: true, call } } as unknown as Services;
  return { s, run, actions, call };
}

describe("Heartbeat reads through Opal's own catalog", () => {
  it("lists supported signed-in apps and preserves the identity of the sign-in", async () => {
    const { s } = service([]);
    expect(await catalogHeartbeatApps(s)).toEqual([{ app: "github", name: "GitHub", stamp: "first" }]);
  });

  it("waits for a worker that checks the sign-in stamp before using an app in the background", async () => {
    const { s, call } = service([]);
    const previous = await call();
    call.mockResolvedValue({ ...previous, heartbeat: false });
    await expect(catalogHeartbeatApps(s)).rejects.toThrow("Update the cloud");
  });

  it("uses the participating notification read and returns a direct link to the review", async () => {
    const { s, run } = service([{ unread: true, reason: "review_requested", subject: {
      title: "Review the calendar change", url: "https://api.github.com/repos/sample/launch/pulls/73",
    } }]);
    const [review] = await catalogHeartbeatFacts(s, "github", now, [], () => true, "abc");
    expect(review?.url).toBe("https://github.com/sample/launch/pull/73");
    expect(run).toHaveBeenCalledWith("github.list_notifications", expect.objectContaining({ perPage: 8, filter: "only_participating" }), "github", "abc");
  });

  it("uses owner priorities for active assigned Linear issues and leaves quiet items out", async () => {
    const issue = { identifier: "OPS-24", title: "Spring launch", url: "https://linear.app/team/issue/OPS-24/spring-launch", priority: 3 };
    const { s, run } = service({ issues: [issue, { ...issue, title: "Routine cleanup" }, { ...issue, url: "https://example.org/issue/OPS-24" }] });
    expect(await catalogHeartbeatFacts(s, "linear", now, ["Spring"], () => true, "abc")).toEqual([
      expect.objectContaining({ title: "Assigned Linear issue", url: "https://linear.app/team/issue/OPS-24" }),
    ]);
    expect(run).toHaveBeenCalledWith("linear.list_issues", expect.objectContaining({ assignee: "me", state: "started" }), "linear", "abc");
  });

  it("skips the call when permission or the action's read hint is missing", async () => {
    const { s, run, actions } = service([]);
    await catalogHeartbeatFacts(s, "github", now, [], () => false, "abc");
    actions.mockResolvedValueOnce([{ action: "github.list_notifications", app: "github", reads: false }]);
    await catalogHeartbeatFacts(s, "github", now, [], () => true, "abc");
    expect(run).not.toHaveBeenCalled();
  });
});
