import { emptyDefinition, type Definition, type RunEvent, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { drafted, overlay, type Draft } from "../src/mini/drafts.ts";
import { miniView, missingOf } from "../src/mini/view.ts";
import { actOf } from "../src/wisp/act.ts";
import { buildOf } from "../src/build.ts";

const collection = '{"id":"c_orders","name":"Orders","title":"f_name","fields":[{"id":"f_name","name":"Order","type":"text"},{"id":"f_due","name":"Due","type":"date"}]}';
const view = '{"id":"v_orders","collection":"c_orders","layout":"table","fields":["f_name","f_due"]}';
const page = '{"id":"p_orders","title":"Orders","kind":"page","data":{},"components":[{"id":"root","component":"Page","children":["list","add"]},{"id":"list","component":"CollectionView","view":"v_orders"},{"id":"add","component":"QuickAdd","collection":"c_orders"}]}';
const start = (path: string, text?: string): RunEvent => ({ type: "tool_start", id: "t1", name: "Write", hint: { path, text } });
const none = () => undefined;

function written(...files: [string, string][]): Draft[] {
  let drafts: Draft[] = [];
  for (const [path, text] of files) drafts = drafted(drafts, "h_first", start(path, text), emptyDefinition()) ?? drafts;
  return drafts;
}

describe("what a hatchling is writing", () => {
  it("is kept as it grows, one draft per file", () => {
    const a = written(["pages/p_orders.json", page.slice(0, 40)], ["pages/p_orders.json", page.slice(0, 90)]);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: "pages", id: "p_orders", done: false, by: "h_first" });
    expect(drafted([], "h_first", start("pages/p_orders.json"), emptyDefinition())).toBeNull();
    expect(drafted([], "h_first", { type: "tool_use", id: "t", name: "Read", input: { file_path: "RULES.md" }, label: "" }, emptyDefinition())).toBeNull();
  });
  it("shows only a new thing as it is typed", () => {
    const base = emptyDefinition();
    const whole = drafted([], "h_first", { type: "tool_use", id: "t", name: "Write", input: { file_path: "pages/p_orders.json", content: page }, label: "" }, base)!;
    // Written again: the finished draft stays until the new text is whole.
    expect(drafted(whole, "h_first", start("pages/p_orders.json", page.slice(0, 40)), base)).toBeNull();
    const has: Definition = { ...base, pages: { p_orders: overlay(base, whole).pages.p_orders! } };
    expect(drafted([], "h_first", start("pages/p_orders.json", page.slice(0, 40)), has)).toBeNull();
    expect(drafted([], "h_first", { type: "tool_use", id: "t", name: "Write", input: { file_path: "pages/p_orders.json", content: page }, label: "" }, has)).toHaveLength(1);
  });
  it("takes the finished file, and a change to part of one", () => {
    const base = emptyDefinition();
    const whole = drafted([], "h_first", { type: "tool_use", id: "t", name: "Write", input: { file_path: "/w/pages/p_orders.json", content: page }, label: "" }, base)!;
    expect(whole[0]).toMatchObject({ done: true, text: page });
    const changed = drafted(whole, "h_first", { type: "tool_use", id: "t2", name: "Edit", input: { file_path: "/w/pages/p_orders.json", old_string: '"title":"Orders"', new_string: '"title":"All orders"' }, label: "" }, base)!;
    expect(overlay(base, changed).pages.p_orders!.title).toBe("All orders");
    expect(drafted(whole, "h_first", { type: "tool_use", id: "t3", name: "Edit", input: { file_path: "/w/pages/p_orders.json", old_string: "not there", new_string: "x" }, label: "" }, base)).toBeNull();
    // With no draft, the change is made to the file as the app has it.
    const has: Definition = { ...base, pages: { p_orders: overlay(base, whole).pages.p_orders! } };
    const fromApp = drafted([], "h_first", { type: "tool_use", id: "t4", name: "Edit", input: { file_path: "pages/p_orders.json", old_string: '"title": "Orders"', new_string: '"title": "Open orders"' }, label: "" }, has)!;
    expect(serialise(has.pages.p_orders)).toContain('"title": "Orders"');
    expect(overlay(has, fromApp).pages.p_orders!.title).toBe("Open orders");
  });
  it("is laid over the definition as far as it has been written", () => {
    const base = emptyDefinition();
    const cut = page.slice(0, page.indexOf('{"id":"add"'));
    const over = overlay(base, written(["collections/c_orders.json", collection.slice(0, collection.indexOf('{"id":"f_due"'))], ["views/v_orders.json", view], ["pages/p_orders.json", cut]));
    expect(over.collections.c_orders!.fields.map((f) => f.id)).toEqual(["f_name"]);
    expect(over.views.v_orders!.collection).toBe("c_orders");
    expect(over.pages.p_orders!.components.map((c) => c.id)).toEqual(["root", "list"]);
    expect(base.pages.p_orders).toBeUndefined();
    // A view of a collection nobody has written is not shown.
    expect(overlay(base, written(["views/v_orders.json", view])).views.v_orders).toBeUndefined();
    // A page with nothing finished in it is still a page: its place can be held.
    expect(overlay(base, written(["pages/p_orders.json", '{"id":"p_orders","tit'])).pages.p_orders).toMatchObject({ title: "", components: [] });
  });
});

describe("the screen the mini window shows", () => {
  const base = emptyDefinition();
  const over = overlay(base, written(["collections/c_orders.json", collection], ["views/v_orders.json", view], ["pages/p_orders.json", page.slice(0, page.indexOf('{"id":"add"'))]));
  it("is the page being written, with the blocks still to come", () => {
    const v = miniView({ page: "p_orders" }, base, over, none)!;
    expect(v).toMatchObject({ fresh: true, real: false, missing: ["add"] });
    expect(missingOf(over.pages.p_orders!)).toEqual(["add"]);
    expect(miniView({ page: "p_new" }, base, over, none)).toMatchObject({ fresh: true, missing: [], page: { components: [] } });
  });
  it("is the page that holds a collection, a view or a record", () => {
    expect(miniView({ collection: "c_orders" }, base, over, none)!.page.id).toBe("p_orders");
    expect(miniView({ view: "v_orders" }, base, over, none)!.page.id).toBe("p_orders");
    expect(miniView({ record: "r_1" }, base, over, () => "c_orders")!.page.id).toBe("p_orders");
    expect(miniView({ record: "r_1" }, base, over, none)).toBeNull();
    expect(miniView({ page: "p_orders" }, over, over, none)).toMatchObject({ fresh: false, real: true });
  });
  it("shows a collection alone when no page holds it", () => {
    const alone = overlay(base, written(["collections/c_orders.json", collection]));
    const v = miniView({ collection: "c_orders" }, base, alone, none)!;
    expect(v).toMatchObject({ fresh: true, real: false, view: { id: "v_mini", collection: "c_orders" } });
    expect(v.page.components[1]).toMatchObject({ component: "CollectionView", view: "v_mini" });
    expect(miniView({ collection: "c_none" }, base, alone, none)).toMatchObject({ fresh: true, page: { components: [] } });
  });
  it("is nothing for the canvas, which is its own place", () => {
    expect(miniView({ card: "t1" }, base, over, none)).toBeNull();
    expect(miniView({ stage: true }, base, over, none)).toBeNull();
  });
});

describe("a file as it begins", () => {
  it("sends the cursor to the page before the write is finished", () => {
    expect(actOf(start("pages/p_orders.json"))).toEqual({ shape: "write", target: { page: "p_orders" } });
    expect(actOf(start("collections/c_orders.json", "{"))).toEqual({ shape: "write", target: { collection: "c_orders" } });
    expect(actOf({ type: "tool_start", id: "t", name: "Write" })).toBeNull();
  });
});

describe("a page left open across a release", () => {
  it("knows which build it is from its entry script", () => {
    expect(buildOf("http://127.0.0.1:4317/assets/index-D-3DlvjZ.js")).toBe("index-D-3DlvjZ");
    expect(buildOf("http://localhost:5173/src/main.tsx")).toBeNull();
    expect(buildOf(null)).toBeNull();
  });
});
