import { serialise } from "@egg/schema";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyOps, OpsError, undoBatch } from "../src/data/ops.ts";
import { parseLine } from "../src/data/quickadd.ts";
import { query } from "../src/data/query.ts";
import { recordsOf } from "../src/data/records.ts";
import { search } from "../src/data/search.ts";
import { applyStructure, previewStructure, redoEntry, timeline, undoEntry } from "../src/definition/structure.ts";
import { first, newEgg, orders, page, view } from "./fixture.ts";

describe("ops", () => {
  it("applies a batch atomically, journals it and undoes it", async () => {
    const egg = await newEgg();
    const r = applyOps(egg.data, { actor: "user", ops: [
      { op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs", f_status: "Open", f_total: "1,200", f_due: "2026-12-01" } },
      { op: "record.create", collection: "c_orders", id: "r_b", data: { f_name: "Desk", f_status: "o_done", f_total: 300 } },
    ] });
    expect(r.created).toEqual(["r_a", "r_b"]);
    const rows = recordsOf(egg.db, "c_orders");
    expect(rows[0]!.data).toMatchObject({ f_status: "o_open", f_total: 1200 });
    expect(query(egg.db, egg.definition, page.data.open)).toEqual({ kind: "value", value: 1 });
    expect(query(egg.db, egg.definition, { collection: "c_orders", aggregate: { fn: "sum", field: "f_total" }, group: "f_status" })).toMatchObject({ kind: "groups", groups: [{ key: "o_open", value: 1200 }, { key: "o_done", value: 300 }] });
    expect(search(egg.db, "chai")[0]).toMatchObject({ ref: "r_a", kind: "record" });
    expect(search(egg.db, "hai").map((h) => h.ref)).toContain("r_a");
    expect(search(egg.db, "rder").some((h) => h.kind === "page")).toBe(true);
    expect(search(egg.db, "100%")).toEqual([]);

    expect(() => applyOps(egg.data, { actor: "user", ops: [
      { op: "record.update", id: "r_a", set: { f_name: "Changed" } },
      { op: "record.update", id: "r_b", set: { f_nope: 1 } },
    ] })).toThrow(OpsError);
    expect(recordsOf(egg.db, "c_orders")[0]!.data.f_name).toBe("Chairs");

    undoBatch(egg.data, r.batch);
    expect(recordsOf(egg.db, "c_orders")).toHaveLength(0);
  });

  it("holds a hatchling to its scope", async () => {
    const egg = await newEgg();
    const scope = { read: ["c_orders"], write: ["c_orders.f_total"], definition: false, internet: false };
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs" } }] });
    expect(() => applyOps(egg.data, { actor: "h_x", ops: [{ op: "record.update", id: "r_a", set: { f_name: "x" } }] }, { scope })).toThrow(/outside/);
    applyOps(egg.data, { actor: "h_x", ops: [{ op: "record.update", id: "r_a", set: { f_total: 5 } }] }, { scope });
  });

  it("sorts one typed line into fields", () => {
    const data = parseLine("Chairs for the studio friday, 40 dollars open", orders as never, undefined, [], new Date(2026, 10, 24));
    expect(data).toMatchObject({ f_name: "Chairs for the studio", f_due: "2026-11-27", f_total: 40, f_status: "o_open" });
  });
});

describe("fixing fields", () => {
  it("splits and merges with a preview, and undo restores the original", async () => {
    const egg = await newEgg();
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs", f_contact: "Dana Lee" } }] });
    await egg.store.userEdit([{ path: "pages/p_home.json", content: serialise({ ...page, title: "Mine" }) }], "Rename");
    const preview = previewStructure(egg, { action: "split", collection: "c_orders", field: "f_contact", names: ["First", "Last"], separator: " " });
    expect(preview.rows[0]).toMatchObject({ before: ["Dana Lee"], after: ["Dana", "Lee"] });
    expect(recordsOf(egg.db, "c_orders")[0]!.data.f_first).toBeUndefined();

    const split = await applyStructure(egg, { action: "split", collection: "c_orders", field: "f_contact", names: ["First", "Last"], separator: " " });
    expect(recordsOf(egg.db, "c_orders")[0]!.data).toMatchObject({ f_first: "Dana", f_last: "Lee", f_contact: "Dana Lee" });
    expect(egg.definition.views.v_orders_main!.fields).toEqual(["f_name", "f_status", "f_due", "f_total", "f_first", "f_last"]);

    await applyStructure(egg, { action: "merge", collection: "c_orders", fields: ["f_first", "f_last"], name: "Person", joiner: " " });
    expect(recordsOf(egg.db, "c_orders")[0]!.data.f_person).toBe("Dana Lee");

    const [merge] = timeline(egg);
    await undoEntry(egg, merge!.id);
    await undoEntry(egg, split.timeline);
    expect(egg.definition.collections.c_orders!.fields.map((f) => f.id)).toEqual(orders.fields.map((f) => f.id));
    expect(egg.definition.views.v_orders_main!.fields).toContain("f_contact");
    expect(recordsOf(egg.db, "c_orders")[0]!.data.f_first).toBeUndefined();
    expect(egg.definition.pages.p_home!.title).toBe("Mine");
  });

  it("redoes what was undone: data, a definition change, and a structure change", async () => {
    const egg = await newEgg();
    const made = applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chai", f_contact: "Dana Lee" } }] });
    await undoEntry(egg, `t_b${made.batch}`);
    expect(recordsOf(egg.db, "c_orders")).toHaveLength(0);
    await redoEntry(egg, `t_b${made.batch}`);
    expect(recordsOf(egg.db, "c_orders")[0]!.data.f_name).toBe("Chai");
    expect(timeline(egg).find((t) => t.id === `t_b${made.batch}`)!.undone).toBe(0);

    const split = await applyStructure(egg, { action: "split", collection: "c_orders", field: "f_contact", names: ["First", "Last"], separator: " " });
    await undoEntry(egg, split.timeline);
    expect(egg.definition.collections.c_orders!.fields.some((f) => f.id === "f_first")).toBe(false);
    await redoEntry(egg, split.timeline);
    expect(egg.definition.collections.c_orders!.fields.some((f) => f.id === "f_first")).toBe(true);
    expect(recordsOf(egg.db, "c_orders")[0]!.data).toMatchObject({ f_first: "Dana", f_last: "Lee" });
    await expect(redoEntry(egg, split.timeline)).rejects.toThrow("Not undone");
    // And it can be undone again.
    await undoEntry(egg, split.timeline);
    expect(recordsOf(egg.db, "c_orders")[0]!.data.f_first).toBeUndefined();

    await egg.store.userEdit([{ path: "pages/p_home.json", content: JSON.stringify({ ...egg.definition.pages.p_home, title: "Mine" }) }], "Rename");
    expect(await egg.store.undoLastEdit()).toBe(true);
    expect(egg.definition.pages.p_home!.title).toBe("Orders");
    expect(await egg.store.redoLastEdit()).toBe(true);
    expect(egg.definition.pages.p_home!.title).toBe("Mine");
  });

  it("turns text into options without touching other values", async () => {
    const egg = await newEgg();
    applyOps(egg.data, { actor: "user", ops: ["Dana", "Dana", "Lee"].map((c, i) => ({ op: "record.create" as const, collection: "c_orders", id: `r_${i}`, data: { f_name: `n${i}`, f_contact: c } })) });
    await applyStructure(egg, { action: "toOptions", collection: "c_orders", field: "f_contact" });
    const f = egg.definition.collections.c_orders!.fields.find((x) => x.id === "f_contact")!;
    expect(f.options!.map((o) => o.name)).toEqual(["Dana", "Lee"]);
    expect(recordsOf(egg.db, "c_orders").map((r) => r.data.f_contact)).toEqual(["o_dana", "o_dana", "o_lee"]);
  });
});

describe("the gate", () => {
  const write = (tree: string, path: string, value: unknown) => writeFileSync(join(tree, path), typeof value === "string" ? value : serialise(value));

  it("rejects an invalid page with precise errors, then merges the fix as one commit with trailers", async () => {
    const egg = await newEgg();
    const tree = await egg.gate.open("run_1");
    write(tree, "pages/p_report.json", { id: "p_report", title: "Report", parent: "p_home", order: "b", kind: "page", why: "orders in full", data: {}, components: [
      { id: "root", component: "Page", children: ["intro", "big"] },
      { id: "intro", component: "Heading", text: "Welcome to your report where you can easily manage everything" },
      { id: "big", component: "Marquee", color: "#ff0000" },
    ] });
    const bad = await egg.gate.land("run_1", { hatchling: first(egg), request: "a report", subject: "Add a report page" });
    expect(bad.status).toBe("rejected");
    const rules = bad.status === "rejected" ? bad.errors.map((e) => e.rule) : [];
    expect(rules).toEqual(expect.arrayContaining(["word-budget", "no-filler", "known-component"]));
    expect(egg.definition.pages.p_report).toBeUndefined();

    write(tree, "pages/p_report.json", { id: "p_report", title: "Report", parent: "p_home", order: "b", kind: "page", why: "orders in full", data: {}, components: [
      { id: "root", component: "Page", children: ["table"] }, { id: "table", component: "Table", view: "v_orders_main", size: "large" },
    ] });
    const ok = await egg.gate.land("run_1", { hatchling: first(egg), request: "a report", subject: "Add a report page" });
    expect(ok.status).toBe("merged");
    expect(egg.definition.pages.p_report).toBeDefined();
    const log = await egg.git.run(["log", "-1", "--format=%B"]);
    expect(log).toContain("Hatchling: h_first");
    expect(log).toContain("Run: run_1");
    await egg.gate.close("run_1");

    const entry = timeline(egg).find((t) => t.run === "run_1")!;
    await undoEntry(egg, entry.id);
    expect(egg.definition.pages.p_report).toBeUndefined();
  });

  it("confines a run to its scope and holds destructive changes for the user", async () => {
    const egg = await newEgg();
    let tree = await egg.gate.open("run_2");
    write(tree, "RULES.md", "anything goes");
    expect((await egg.gate.land("run_2", { hatchling: first(egg), request: "x", subject: "x" })).status).toBe("rejected");
    await egg.gate.close("run_2");

    tree = await egg.gate.open("run_3");
    write(tree, "collections/c_orders.json", { ...orders, fields: orders.fields.filter((f) => f.id !== "f_contact") });
    write(tree, "views/v_orders_main.json", { id: "v_orders_main", collection: "c_orders", layout: "table", fields: ["f_name"], layouts: {} });
    const held = await egg.gate.land("run_3", { hatchling: first(egg), request: "tidy", subject: "Remove Contact" });
    expect(held.status).toBe("held");
    expect(egg.definition.collections.c_orders!.fields).toHaveLength(5);
    if (held.status === "held") expect((await egg.gate.acceptHeld(held.proposal, first(egg))).status).toBe("merged");
    expect(egg.definition.collections.c_orders!.fields).toHaveLength(4);
  });

  it("rebases onto the user's edits and never overwrites them", async () => {
    const egg = await newEgg();
    const tree = await egg.gate.open("run_4");
    await egg.store.userEdit([{ path: "pages/p_home.json", content: serialise({ ...page, title: "My orders" }) }], "Rename");
    write(tree, "views/v_open.json", { id: "v_open", collection: "c_orders", layout: "list", fields: ["f_name"], layouts: {} });
    expect((await egg.gate.land("run_4", { hatchling: first(egg), request: "x", subject: "Add a view" })).status).toBe("merged");
    expect(egg.definition.pages.p_home!.title).toBe("My orders");
    expect(egg.definition.views.v_open).toBeDefined();
  });

  it("asks which change wins a clash, and accepting lets the run's change win without asking again", async () => {
    const egg = await newEgg();
    const tree = await egg.gate.open("run_5");
    await egg.store.userEdit([
      { path: "pages/p_home.json", content: serialise({ ...page, title: "My orders" }) },
      { path: "views/v_orders_main.json", content: serialise({ ...view, layout: "list" }) },
    ], "Rename");
    write(tree, "pages/p_home.json", { ...page, title: "Shop orders" });
    const clash = await egg.gate.land("run_5", { hatchling: first(egg), request: "rename it", subject: "Rename home" });
    expect(clash.status).toBe("conflict");
    expect(egg.definition.pages.p_home!.title).toBe("My orders");
    await egg.gate.close("run_5", true);

    if (clash.status === "conflict") expect((await egg.gate.acceptHeld(clash.proposal, first(egg))).status).toBe("merged");
    expect(egg.definition.pages.p_home!.title).toBe("Shop orders");
    expect(egg.definition.views.v_orders_main!.layout).toBe("list");
    expect(egg.db.all("SELECT id FROM proposals")).toHaveLength(1);
    expect(await egg.git.run(["log", "-1", "--format=%s"])).toContain("Rename home");
  });
});
