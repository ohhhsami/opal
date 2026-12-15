// The local half handing its cloud half a task in the middle of a conversation, and the answer coming back.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { waitingSetups } from "../src/runs/setup-queue.ts";
import { buildBrief } from "../src/runs/brief.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const pip = { id: "h_prices", name: "Pip", job: "Keep prices current", kind: "researcher", runs: "cloud+local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 5 }, createdBy: "h_first", why: "A test" } as never;

async function world(cloudRun: { status: string; outcome?: string; answer?: string | null } = { status: "running" }, connected = true, oldWorker = false) {
  const egg = await newEgg();
  (egg.definition.hatchlings as Record<string, unknown>).h_prices = pip;
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    if (oldWorker && path.includes("/runs/")) return new Response("unknown route", { status: 404 });
    calls.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
    const body = path.endsWith("/run") ? { run: "run_c" + calls.filter(c => c.path.endsWith("/run")).length }
      : path.includes("/runs/") ? { id: "run_c1", outcome: null, answer: null, endedAt: null, ...cloudRun }
      : path.endsWith("/state") ? { status: "idle", lastRun: oldWorker && cloudRun.status === "done" ? { id: "run_c1", at: "", outcome: cloudRun.outcome, tokens: 1 } : null }
      : path.endsWith("/inbox") ? { items: [], cursor: 0 } : { ok: true };
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: base as never, keys: { cloudUrl: connected ? "https://cloud.test" : "", cloudToken: "t" }, fetcher });
  return { egg, s, calls };
}

describe("the local half gives its cloud half work", () => {
  it("keeps cloud growth retryable on refusal and working until its accepted run delivers", async () => {
    const result = { status: "running", answer: "", outcome: "" };
    const { s, calls } = await world(result);
    const helper = "h_prices", path = "gp_first_task";
    const idea = () => s.growth.get(helper)?.paths.find(p => p.id === path);
    await s.growth.reviewAll("test");
    const launch = vi.spyOn(s.cloud, "runNow").mockResolvedValueOnce({ run: null, error: "needs-sign-in" });
    try {
      s.growth.grow(helper, path);
      await vi.waitFor(() => expect(idea()).toMatchObject({ status: "suggested", issue: expect.stringContaining("Sign in to Claude (Claude Code CLI) on Pip’s cloud computer") }));
      s.growth.grow(helper, path);
      expect(s.growth.grow(helper, path)).toBe(false);
      await vi.waitFor(() => expect(calls.filter(c => c.path.endsWith("/run"))).toHaveLength(1));
      await s.errands.check();
      expect(idea()?.status).toBe("approved");
      expect(idea()?.issue).toBeUndefined();
      Object.assign(result, { status: "done", outcome: "done", answer: "Prices updated." });
      await s.errands.check();
      expect(idea()?.status).toBe("built");
      expect(launch).toHaveBeenCalledTimes(2);
    } finally { await s.stop(); }
  });

  it.each(["dropped", "switched", "restored"])("checks ownership on network retry (%s)", async mode => {
    const { s, calls } = await world();
    try {
      const thread = s.stage.thread;
      s.runs.requests.opened(thread, "h_prices", "Read my inbox", "local");
      const id = s.runs.requests.ofRun("local")!;
      vi.spyOn(s.cloud, "runNow").mockRejectedValueOnce(new Error("offline"));
      expect(await s.errands.send(pip, "Read my inbox", undefined, thread, "local")).toContain("Queued");
      if (mode === "dropped") s.runs.requests.drop(id);
      if (mode === "switched") s.keys.cloudToken = "another-account";
      await s.errands.check();
      expect(calls.filter(c => c.path.endsWith("/digest") || c.path.endsWith("/run"))).toHaveLength(mode === "restored" ? 2 : 0);
      expect(s.runs.requests.get(id)?.status).toBe(mode === "restored" ? "waiting" : mode === "dropped" ? "dropped" : "open");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it.each(["ready", "dropped", "changed", "during preflight"])("keeps a preflight handoff until verified model sign-in (%s)", async state => {
    const { s, calls } = await world();
    try {
      const thread = s.stage.thread;
      s.runs.requests.opened(thread, "h_prices", "Read my inbox", "local");
      const id = s.runs.requests.ofRun("local")!;
      const status = vi.spyOn(s.cloud, "state").mockResolvedValue({ machine: { signedIn: [], thinksWith: { agent: "claude", by: "nothing" } } } as never);
      expect(await s.errands.send(pip, "Read my inbox", undefined, thread, "local")).toContain("resume automatically");
      expect(waitingSetups(s)).toMatchObject([{ title: "Claude sign-in needed" }]);
      await s.errands.check();
      const launches = () => calls.filter(c => c.path.endsWith("/run"));
      expect(launches()).toHaveLength(0);
      if (state === "dropped") s.runs.requests.drop(id);
      if (state === "changed") s.keys.cloudToken = "different";
      status.mockResolvedValue({ machine: { signedIn: ["claude"], thinksWith: { agent: "claude", by: "sign-in" } } } as never);
      if (state === "during preflight") {
        const machine = { signedIn: ["claude"], thinksWith: { agent: "claude", by: "sign-in" } };
        status.mockResolvedValueOnce({ machine } as never).mockImplementationOnce(async () => {
          s.runs.requests.drop(id);
          return { machine } as never;
        });
      }
      await Promise.all([s.errands.check(), s.errands.check()]);
      await s.errands.check();
      expect(launches()).toHaveLength(state === "ready" ? 1 : 0);
      if (state === "ready") expect(waitingSetups(s)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("has a computer tool only with a computer and a connected cloud", async () => {
    const { s } = await world();
    const names = (h: unknown) => eggTools(s, { id: "run_1", hatchling: h as never, tree: null }).map((t) => t.name);
    expect(names(pip)).toContain("computer");
    expect(names({ ...(pip as object), runs: "local" })).not.toContain("computer");
    const off = await world(undefined, false);
    expect(eggTools(off.s, { id: "run_1", hatchling: pip, tree: null }).map((t) => t.name)).not.toContain("computer");
  });

  it("reads the exact dated Markdown from its own private Library before a local delivery", async () => {
    const { egg, s } = await world();
    const key = "Daily readings/2026-12-05.md";
    const original = "# December 5\n\nA previously saved reading.";
    const requests: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      requests.push(path);
      if (path === "/h/h_prices/library") return Response.json({ files: [{ key, name: "2026-12-05.md" }] });
      if (path === "/h/h_prices/files/" + encodeURIComponent(key)) return new Response(original, { headers: { "content-type": "text/markdown" } });
      return new Response("file not found", { status: 404 });
    });
    const service = new Services(egg, { driver: new FakeDriver(), settings: base as never, keys: s.keys, fetcher });
    try {
      const tool = eggTools(service, { id: "run_lookup", tree: null, cwd: join(egg.dir, "runs", "lookup"), hatchling: pip }).find(t => t.name === "library")!;
      expect(await tool.handler({})).toContain(key);
      expect(await tool.handler({ key })).toContain(original);
      expect(await tool.handler({ key: "../other" })).toContain("Invalid");
      await expect(tool.handler({ key: "Daily readings/2026-12-06.md" })).rejects.toThrow("404");
      expect(requests).toHaveLength(3);
    } finally { await service.stop(); await s.stop(); }
  });

  it("is told about its two halves, and never that it cannot reach its computer", async () => {
    const { egg } = await world();
    expect(buildBrief(pip, egg.definition, "", true)).toContain("## Your two halves");
    expect(buildBrief(pip, egg.definition, "", false)).not.toContain("## Your two halves");
  });

  it("starts a run in the cloud with the task, with a durable operation for each handoff", async () => {
    const { s, calls } = await world();
    const said = await s.errands.send(pip, "Find this week's flour price", "talk_pip");
    expect(said).toMatch(/^Started on your computer/);
    expect(calls.find((c) => c.path === "/h/h_prices/run")!.body.task).toContain("Find this week's flour price");
    expect(await s.errands.send(pip, "Another", "talk_pip")).toMatch(/^Started on your computer/);
    const ops = calls.filter(c => c.path.endsWith("/run")).map(c => c.body.operation);
    expect(new Set(ops).size).toBe(2);
    s.errands.stop();
  });

  it("waits while the run goes, then pulls what it proposed and the hatchling tells the user in the same conversation", async () => {
    const going = await world({ status: "running" });
    const later = vi.spyOn(going.s.runs, "startWhenFree").mockResolvedValue(null);
    await going.s.errands.send(pip, "Find the flour price", "talk_pip");
    await going.s.errands.check();
    expect(later).not.toHaveBeenCalled();
    going.s.errands.stop();

    const done = await world({ status: "done", outcome: "done: found", answer: "Flour is 1.20 a kilo (example.com)." });
    const turn = vi.spyOn(done.s.runs, "startWhenFree").mockResolvedValue(null);
    await done.s.errands.send(pip, "Find the flour price", "talk_pip");
    await done.s.errands.check();
    expect(done.calls.some((c) => c.path === "/h/h_prices/inbox")).toBe(true);
    expect(turn).not.toHaveBeenCalled();
    expect(done.s.talks.bubbles("talk_pip").map((b) => b.text)).toEqual(["Flour is 1.20 a kilo (example.com)."]);
    expect(await done.s.errands.send(pip, "Next", "talk_pip")).toMatch(/^Started/);
    done.s.errands.stop();
  });

  it("attaches the full answer once to the original thread after a switch and a failed delivery", async () => {
    const answer = "Day one\n" + "A detailed reading. ".repeat(500) + "\nDay two";
    const { s, egg } = await world({ status: "done", outcome: "done", answer });
    egg.definition.hatchlings.h_prices = { ...egg.definition.hatchlings.h_prices!, name: null };
    const thread = s.stage.thread;
    s.stage.bubble("user", "Read both days");
    await s.errands.send(pip, "Read both days", undefined, thread);
    s.errands.stop();
    s.stage.newThread();
    const write = vi.spyOn(s.stage, "bubble").mockImplementationOnce(() => { throw new Error("write failed"); });
    await expect(s.errands.check()).rejects.toThrow("write failed");
    write.mockRestore();
    expect(egg.db.all("SELECT id FROM files")).toHaveLength(0);

    await s.errands.check();
    await s.errands.check();
    expect(s.stage.snapshot().bubbles).toHaveLength(0);
    const replies = s.talks.bubbles(thread).filter((b) => b.who === "hatchling");
    expect(replies).toHaveLength(1);
    const file = replies[0]!.attachments![0]!;
    expect(file.name).toBe("Researcher — reply.md");
    expect(readFileSync(join(egg.dir, "files", file.id), "utf8")).toBe(answer);
    expect(s.talks.bubbles("w.h_prices")[0]?.attachments).toEqual([file]);
    expect(egg.db.all("SELECT id FROM files")).toHaveLength(1);
  });

  it("delivers a delegated computer tool reply in the thread where the helper started", async () => {
    const { s } = await world({ status: "done", outcome: "done", answer: "Both days are here." });
    const thread = s.stage.thread;
    s.stage.bubble("user", "Read both days");
    s.stage.newThread();
    const tool = eggTools(s, { id: "run_1", hatchling: pip, tree: null, here: true, thread }).find((t) => t.name === "computer")!;
    await tool.handler({ task: "Read both days" });
    await s.errands.check();
    expect(s.stage.snapshot().bubbles).toHaveLength(0);
    expect(s.talks.bubbles(thread).at(-1)?.text).toBe("Both days are here.");
  });

  it("keeps an overdue errand through failed polls, then delivers the answer once", async () => {
    const { egg, s } = await world({ status: "done", outcome: "done", answer: "Both days are here." });
    egg.db.setMeta("cloud:errands", JSON.stringify([{ hatchling: "h_prices", run: "run_c1", task: "Both days", talk: "talk_pip", at: "2020-01-01" }]));
    const offline = vi.spyOn(s.cloud, "call").mockRejectedValue(new Error("offline"));
    await s.errands.check();
    await s.errands.check();
    offline.mockRestore();
    await s.errands.check();
    expect(s.talks.bubbles("talk_pip").map((b) => b.text)).toEqual(["I’m still waiting for my computer’s answer.", "Both days are here."]);
    expect(egg.db.meta("cloud:errands")).toBe("[]");
  });

  it("keeps a model block across threads and lets an explicit retry reach a signed-in computer once", async () => {
    const { s, calls } = await world({ status: "done", outcome: "error: Model access needed. Sign in." });
    try {
      const thread = s.stage.thread;
      const task = "Read my latest email";
      const requests = s.runs.requests;
      requests.opened(thread, "h_prices", task, "local");
      await s.errands.send(pip, task, undefined, thread, "local");
      s.stage.bubble("user", task);
      s.stage.newThread();
      await s.errands.check();
      expect(waitingSetups(s)).toMatchObject([{ title: "Claude sign-in needed" }]);
      expect(requests.forPage()).toMatchObject({ requests: [], otherDecisions: [{ status: "open", note: "Model access needed" }] });
      const [request] = requests.forPage().otherDecisions;
      vi.spyOn(s.cloud, "state").mockResolvedValue({ machine: { thinksWith: { agent: "claude", by: "sign-in" } } } as never);
      await s.cloud.helperState("h_prices");
      expect(waitingSetups(s)).toEqual([]);
      const launches = () => calls.filter(c => c.path.endsWith("/run"));
      expect(launches()).toHaveLength(1);
      requests.opened(thread, "h_prices", task, "retry", undefined, request!.id);
      await s.errands.send(pip, task, undefined, thread, "retry");
      await s.errands.send(pip, task, undefined, thread, "retry");
      expect(launches()).toHaveLength(2);
      expect(launches()[1]!.body.operation).not.toBe(launches()[0]!.body.operation);
      expect(requests.forPage().otherDecisions).toEqual([]);
    } finally { await s.stop(); }
  });

  it("returns a cloud failure to the chat that requested the lookup", async () => {
    const { s } = await world({ status: "done", outcome: "failed: OpenAI API quota exceeded" });
    try {
      s.runs.requests.opened(s.stage.thread, "h_prices", "Read my latest email", "local");
      await s.errands.send(pip, "Read my latest email", undefined, s.stage.thread, "local");
      await s.errands.check();
      expect(s.stage.history(s.stage.thread).at(-1)).toMatchObject({ requestedReply: true, text: expect.stringContaining("OpenAI API quota") });
    } finally { await s.stop(); }
  });

  it("still gives the answer when one part was refused, with why in plain words", async () => {
    const { s } = await world({ status: "done", outcome: 'undelivered: [{"code":"too_big","maximum":60,"path":["content","title"]}]', answer: "The order was not placed. Nothing was paid." });
    try {
      s.runs.requests.opened(s.stage.thread, "h_prices", "Buy the sponge", "local");
      await s.errands.send(pip, "Buy the sponge", undefined, s.stage.thread, "local");
      s.cloud.recordReceipt("h_prices", { seq: 1, outcome: "rejected", note: '[{"code":"too_big","maximum":60,"path":["content","title"]}]' }, "run_c1", "finding");
      await s.errands.check();
      const last = s.stage.history(s.stage.thread).at(-1)!;
      expect(last.text).toBe("The order was not placed. Nothing was paid.\n\nOne part of this could not be kept in Opal. It did not fit what Opal accepts.");
      expect(last.text).not.toContain("too_big");
    } finally { await s.stop(); }
  });

  it("names the conversation the owner asked in, so a sign-in yes given there covers its next task too", async () => {
    const { s, calls } = await world();
    s.runs.requests.opened(s.stage.thread, "h_prices", "Order the flour", "run_local");
    await s.errands.send(pip, "Order the flour", undefined, s.stage.thread, "run_local");
    await s.errands.send(pip, "Order the flour, from the other shop", "talk_pip", s.stage.thread, "run_local");
    // Work nobody asked for in a conversation names none: every sign-in there asks.
    await s.errands.send(pip, "Find this week's flour price", "talk_pip");
    s.errands.stop();
    expect(calls.filter((c) => c.path.endsWith("/run")).map((c) => c.body.scope)).toEqual([s.stage.thread, "talk_pip", undefined]);
  });

  it("keeps a promised file open when the cloud only returns a claim", async () => {
    const { s, egg } = await world({ status: "done", outcome: "done: saved", answer: "I saved the file." });
    s.runs.requests.opened(s.stage.thread, "h_prices", "Save the price list", "run_local");
    await s.errands.send(pip, "Save the price list", undefined, s.stage.thread, "run_local", "file");
    s.errands.stop();
    expect(s.runs.requests.inView()[0]?.status).toBe("waiting");
    const pull = vi.spyOn(s.cloud, "pull").mockRejectedValueOnce(new Error("offline"));
    await s.errands.check();
    expect(s.runs.requests.inView()[0]?.status).toBe("waiting");
    pull.mockRestore();
    await s.errands.check();
    // The claim is shown, and the helper is woken to deal with the file that did not come (cloud/wake.ts).
    expect(s.stage.history(s.stage.thread).at(-1)?.text).toBe("Opal received no file for this task.");
    expect(egg.db.meta("cloud:errands")).toBe("[]");
    await vi.waitFor(() => expect(s.runs.requests.inView()[0]).toMatchObject({ status: "open", note: "Completion unconfirmed" }), 10_000);
    expect((s.driver as FakeDriver).prompts.at(-1)).toContain("Opal received no file for this task.");
    await s.stop();
  });

  it("says why when the computer does not finish", async () => {
    const { s } = await world({ status: "done", outcome: "failed: the agent exited with code 1" });
    await s.errands.send(pip, "Find the flour price");
    await s.errands.check();
    expect(s.stage.snapshot().bubbles.at(-1)?.text).toContain("failed: the agent exited");
  });

  it("reads the answer from the state on a worker deployed before runs could be read", async () => {
    const { s } = await world({ status: "done", outcome: "done: Flour is 1.20 a kilo." }, true, true);
    await s.errands.send(pip, "Find the flour price");
    await s.errands.check();
    expect(s.stage.snapshot().bubbles.at(-1)?.text).toContain("Flour is 1.20 a kilo.");
  });
});

describe("the room knows which computers are at work", () => {
  it("announces a model quota failure once per cloud run", async () => {
    const { s } = await world();
    try {
      const notices: string[] = [];
      s.egg.stream.subscribe(e => { if (e.type === "notice") notices.push(e.text); });
      const last = { id: "r1", at: "", tokens: 0, outcome: "failed: Quota exceeded. Check your plan and billing details." };
      s.working.saw("h_prices", "asleep", last);
      s.working.saw("h_prices", "idle", last);
      expect(waitingSetups(s)).toMatchObject([{ title: "Model quota reached" }]);
      s.working.saw("h_prices", "idle", { ...last, id: "r2", outcome: "done: Checked the quota." });
      expect(waitingSetups(s)).toEqual([]);
      expect(notices).toEqual(["Pip · Model quota reached"]);
      const paid = { ...last, id: "r3", outcome: "failed: The OpenAI API key in Opal Settings has reached its quota." };
      s.working.saw("h_prices", "idle", paid);
      expect(notices.at(-1)).toBe("Pip · OpenAI API quota reached");
      expect(waitingSetups(s)).toMatchObject([{ target: { kind: "model-key", provider: "openai" } }]);
      s.working.saw("h_prices", "idle", paid, { agent: "codex", by: "sign-in" });
      expect(waitingSetups(s)).toEqual([]);
    } finally { await s.stop(); }
  });

  it("lists a computer from the run the local half starts, with its task as work under way, until its state says it is done", async () => {
    const { roomNow } = await import("../src/hatchlings/room.ts");
    const { s } = await world({ status: "running" });
    const seen: string[][] = [];
    s.egg.stream.subscribe((ev) => { if (ev.type === "computers") seen.push(ev.hatchlings); });
    await s.errands.send(pip, "Find this week's flour price", "talk_pip");
    const room = roomNow(s);
    expect(room.computers.map((c) => c.hatchling)).toEqual(["h_prices"]);
    expect(room.now.find((n) => n.hatchling === "h_prices")?.text).toContain("flour price");
    s.working.saw("h_prices", "idle");
    expect(roomNow(s).computers).toEqual([]);
    expect(seen).toEqual([["h_prices"], []]);
    s.errands.stop();
    s.working.stop();
  });
});
