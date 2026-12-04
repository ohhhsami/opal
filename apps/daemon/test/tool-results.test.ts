import { expect, it } from "vitest";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Services } from "../src/services.ts";
import { eggTools } from "../src/runs/tools.ts";
import { applyOps } from "../src/data/ops.ts";
import { newEgg, first } from "./fixture.ts";

it("pages a saved read across turns and can jump straight to an exact correction", async () => {
  const egg = await newEgg();
  const s = new Services(egg, { settings: { agent: "fake", models: {} }, keys: {} } as never);
  const tools = (memory: string, run = "run_1") => Object.fromEntries(
    eggTools(s, { id: run, memory, tree: null, hatchling: first(egg) }).map(t => [t.name, t.handler]));
  const start = tools("main");
  const resumed = tools("main", "run_2");
  const thread = s.stage.thread;
  s.stage.bubble("user", "Find the invoice.");
  expect(await start.other_work!({ thread })).toBe("User: Find the invoice.");
  const words = "x".repeat(799 - "User: Find the invoice.\nUser: ".length) + "🌱" + " check".repeat(1800) + " Exact correction: 320. Exact correction: 325.";
  s.stage.bubble("user", words);
  const expected = "User: Find the invoice.\nUser: " + words;
  const result = JSON.parse(await start.other_work!({ thread }));
  expect(result.total).toBe(expected.length);
  expect(result.text.length).toBe(799);
  s.stage.bubble("user", "A later message.");
  let retrieved = result.text;
  let offset = result.next;
  while (offset !== null) {
    const part = JSON.parse(await resumed.read_result!({ handle: result.handle, offset }));
    retrieved += part.text;
    expect(part.next === null || part.next > offset).toBe(true);
    offset = part.next;
  }
  expect(retrieved).toBe(expected);
  expect(await resumed.read_result!({ handle: result.handle, full: true })).toBe(expected);
  const found = JSON.parse(await start.other_work!({ thread, find: "Exact correction" }));
  expect(found.text).toContain("Exact correction: 320.");
  const later = JSON.parse(await resumed.read_result!({ handle: found.handle, find: "Exact correction", offset: found.nextMatch }));
  expect(later.text).toContain("Exact correction: 325.");
  expect(later.match).toBeGreaterThan(found.match);
  expect(later.nextMatch).toBeNull();
  expect(JSON.parse(await resumed.read_result!({ handle: result.handle, find: "A later message" })).match).toBeNull();
  expect(await tools("beside").read_result!({ handle: result.handle })).toContain("unavailable");
  expect(await resumed.read_result!({ handle: "../definition/egg.json" })).toContain("unavailable");
  await egg.close();
});

it("keeps small queries inline and takes large snapshots after field permissions are applied", async () => {
  const egg = await newEgg();
  const s = new Services(egg, { settings: { agent: "fake", models: {} }, keys: {} } as never);
  const h = first(egg);
  const tools = (read: string[]) => Object.fromEntries(eggTools(s, {
    id: "run_x", tree: null, hatchling: { ...h, scope: { ...h.scope, read } },
  }).map(t => [t.name, t.handler]));
  const args = { spec: { collection: "c_orders" } };
  const wide = tools(["*"]);
  expect(await wide.query!(args)).toBe("[]");
  const name = "Order ".repeat(2000);
  applyOps(egg.data, { actor: "user", reason: "Test", ops: [
    { op: "record.create", collection: "c_orders", data: { f_name: name, f_contact: "private@example.org" } },
  ] });
  const root = join(egg.dir, "runs", "results");
  await mkdir(join(root, "1"), { recursive: true });
  const full = JSON.parse(await wide.query!(args));
  expect(await readdir(root)).not.toContain("1");
  const narrow = tools(["c_orders.f_name"]);
  expect(await narrow.read_result!({ handle: full.handle })).toContain("unavailable");
  const reduced = JSON.parse(await narrow.query!(args));
  const rows = JSON.parse(await narrow.read_result!({ handle: reduced.handle, full: true }));
  expect(rows[0].f_name).toBe(name);
  expect(rows[0]).not.toHaveProperty("f_contact");
  await egg.close();
});
