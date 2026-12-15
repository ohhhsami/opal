import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { helperRoutes } from "../src/hatchlings/routes.ts";
import { answerRoutes } from "../src/http/answers.ts";
import { Router } from "../src/http/router.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { waitingSetups } from "../src/runs/setup-queue.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const helper = { id: "h_pip", name: "Pip", job: "Keep prices current", kind: "researcher", runs: "cloud+local", schedule: "manual",
  scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] },
  budget: { tokensPerRun: 1000, runsPerDay: 1 }, createdBy: "h_first", why: "A test" };
const next = { ...helper, id: "h_kit", name: "Kit", kind: "analyst", job: "Review prices" };

async function world() {
  const egg = await newEgg();
  const assigned = new Set<string>();
  const parked: string[] = [];
  const cloud = { offline: false, elsewhere: 19 };
  const fetcher = (async (url: string) => {
    const path = new URL(url).pathname;
    const id = path.split("/")[2]!;
    if (path.endsWith("/park")) {
      if (cloud.offline) throw new Error("offline");
      parked.push(id);
      assigned.delete(id);
      return Response.json({ parked: true });
    }
    if (path.endsWith("/provision")) {
      if (!assigned.has(id) && assigned.size + cloud.elsewhere >= 20)
        return Response.json({ error: "All 20 cloud computers are in use", detail: "computer-limit" }, { status: 403 });
      assigned.add(id);
    }
    if (path === "/computers") return Response.json({ used: assigned.size + cloud.elsewhere, limit: 20, helpers: [...assigned] });
    return Response.json({ ok: true });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: { egg: "Test", agent: "fake", models: {}, sandbox: false } as never,
    keys: { networkUrl: "https://shared.test", networkAccount: { id: "a_1", name: "Ana" }, networkToken: "session" }, fetcher });
  const router = new Router();
  helperRoutes(router, () => s);
  answerRoutes(router, () => s);
  async function ask(method: string, url: string, body?: unknown) {
    const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { url, method, headers: {} });
    let status = 0, result = "";
    const res = { writeHead(code: number) { status = code; return this; }, end(t: string) { result = t; } };
    await router.handle(req as never, res as never);
    return { status, json: JSON.parse(result || "{}") };
  }
  return { s, ask, cloud, assigned, parked };
}

describe("making room on the shared cloud", () => {
  it("keeps an actionable alert until letting a helper go and retrying succeeds", async () => {
    const { s, ask, assigned, parked } = await world();
    try {
      await s.bus.arrive(helper, true);
      await s.bus.arrive(next, true);
      expect(waitingSetups(s)).toMatchObject([{ title: "All 20 cloud computers are in use", target: { kind: "retry-computer", full: true, hatchling: next.id } }]);
      const retry = "/api/setup/requests/" + waitingSetups(s)[0]!.id + "/retry";
      expect((await ask("GET", "/api/cloud/computers")).json.helpers).toEqual([helper.id]);
      expect((await ask("DELETE", "/api/hatchlings/h_pip")).status).toBe(200);
      expect((await ask("POST", retry)).status).toBe(200);
      expect(assigned).toEqual(new Set([next.id]));
      expect(parked).toEqual([helper.id]);
      expect(waitingSetups(s)).toEqual([]);
      await s.egg.store.undoLastEdit();
      await s.inStep.reconcile();
      expect(waitingSetups(s)[0]?.target).toMatchObject({ hatchling: helper.id, full: true });
    } finally { await s.stop(); }
  });

  it("keeps a local helper local on refusal and releases only a missing helper after a reset", async () => {
    const { s, ask, assigned, parked } = await world();
    try {
      assigned.add("h_before");
      await s.bus.arrive({ ...helper, runs: "local" }, true);
      const give = () => ask("POST", "/api/hatchlings/h_pip/computer");
      expect((await give()).status).toBe(409);
      expect(s.egg.definition.hatchlings.h_pip!.runs).toBe("local");
      for (const id of ["h_first", "h_pip", "h_other"]) expect((await ask("DELETE", "/api/cloud/computers/" + id)).status).toBe(409);
      expect((await ask("DELETE", "/api/cloud/computers/h_before")).status).toBe(200);
      expect(parked).toEqual(["h_before"]);
      expect((await give()).status).toBe(200);
      expect(s.egg.definition.hatchlings.h_pip!.runs).toBe("cloud+local");
    } finally { await s.stop(); }
  });

  it("merges only on approval, then frees the departing computer and restores it on undo", async () => {
    const { s, ask, cloud, assigned } = await world();
    try {
      cloud.elsewhere = 18;
      await s.bus.arrive(helper, true);
      await s.bus.arrive(next, true);
      const merge = (into: string) => ask("POST", "/api/cloud/computers/merge", { from: helper.id, into });
      expect((await merge("h_first")).status).toBe(409);
      expect((await merge(helper.id)).status).toBe(400);
      const card = (await merge(next.id)).json;
      expect(card).toMatchObject({ kind: "merge", status: "waiting" });
      expect((await merge(next.id)).json.id).toBe(card.id);
      expect(assigned.size).toBe(2);
      await s.proposals.decide(card.id, true);
      expect(assigned).toEqual(new Set([next.id]));
      await s.egg.store.undoLastEdit();
      await s.inStep.reconcile();
      expect(assigned.size).toBe(2);
    } finally { await s.stop(); }
  });

  it("can retry Opal’s chat computer without offering Opal for removal", async () => {
    const { s, ask, assigned, cloud } = await world();
    try {
      s.settings.phone = { on: true, reads: [] };
      cloud.elsewhere = 20;
      await s.cloud.sync();
      const card = waitingSetups(s)[0]!;
      expect(card.target).toMatchObject({ hatchling: "h_first", full: true });
      cloud.elsewhere--;
      expect((await ask("POST", "/api/setup/requests/" + card.id + "/retry")).status).toBe(200);
      expect(assigned.has("h_first")).toBe(true);
      expect((await ask("DELETE", "/api/cloud/computers/h_first")).status).toBe(409);
      expect(waitingSetups(s)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("reclaims previously paused slots once, retrying an interrupted release", async () => {
    const { s, cloud, assigned, parked } = await world();
    try {
      cloud.offline = true;
      assigned.add(helper.id);
      s.egg.db.setMeta("cloud:known", JSON.stringify({ h_pip: { h: helper, gone: true } }));
      await s.inStep.reconcile();
      expect(assigned.size).toBe(1);
      cloud.offline = false;
      await s.cloud.sync();
      await s.inStep.reconcile();
      expect(parked).toEqual([helper.id]);
      expect(assigned.size).toBe(0);
    } finally { await s.stop(); }
  });
});
