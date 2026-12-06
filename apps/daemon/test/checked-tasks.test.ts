import { type Collection, serialise } from "@egg/schema";
import { afterEach, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { getRecord } from "../src/data/records.ts";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { range } from "../src/personal/time.ts";
import { newEgg } from "./fixture.ts";

const active: Services[] = [];
afterEach(async () => {
  while (active.length) {
    const s = active.pop()!;
    await s.stop();
    await s.egg.close();
  }
});
const w = range("Europe/London", "2026-10-20", "2026-11-07", Date.parse("2026-10-24T10:00Z"));
const chores: Collection = {
  id: "c_chores",
  name: "Chores",
  title: "f_title",
  fields: [
    { id: "f_title", name: "Name", type: "text" },
    { id: "f_owner", name: "Assignee", type: "person" },
    { id: "f_done", name: "Done", type: "checkbox" },
  ],
  personal: { version: 1, mappings: [{ kind: "tasks", owner: { field: "f_owner", is: "owner" }, when: [], done: { field: "f_done", is: true } }] },
};

it("keeps a ticked task until cleared, and unticking restores its source", async () => {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver: new FakeDriver(), keys: {}, fetcher: fetch });
  active.push(s);
  await egg.store.userEdit([{ path: "collections/c_chores.json", content: serialise(chores) }], "Add chores");
  applyOps(egg.data, {
    actor: "user",
    ops: [
      { op: "record.create", id: "r_bins", collection: "c_chores", data: { f_title: "Bins", f_owner: "owner", f_done: false } },
      { op: "record.create", id: "r_post", collection: "c_chores", data: { f_title: "Post", f_owner: "owner", f_done: false } },
    ],
  });
  const p = s.personal;
  const bins = p.summary(w).rows.find((r) => r.title === "Bins")!;
  p.act({ key: bins.key, op: "done", revision: bins.revision }, w);
  let now = p.summary(w);
  expect(now.rows.map((r) => r.title)).toEqual(["Post"]);
  expect(now.checkedTasks).toEqual([expect.objectContaining({ title: "Bins", checked: true })]);
  expect(getRecord(egg.db, "r_bins")?.data.f_done).toBe(true);

  p.act({ key: bins.key, op: "undone", revision: bins.revision }, w);
  now = p.summary(w);
  expect(now.rows.map((r) => r.title).sort()).toEqual(["Bins", "Post"]);
  expect(now.checkedTasks).toEqual([]);
  expect(getRecord(egg.db, "r_bins")?.data.f_done).toBe(false);

  for (const r of p.summary(w).rows) p.act({ key: r.key, op: "done", revision: r.revision }, w);
  expect(p.summary(w).checkedTasks).toHaveLength(2);
  p.clearChecked();
  now = p.summary(w);
  expect(now.rows).toEqual([]);
  expect(now.checkedTasks).toEqual([]);
});
