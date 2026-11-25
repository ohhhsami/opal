import { type Hatchling, serialise } from "@egg/schema";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Egg } from "../src/egg.ts";

export const orders = {
  id: "c_orders", name: "Orders", icon: "box", title: "f_name", why: "orders to fulfil",
  fields: [
    { id: "f_name", name: "Order", type: "text" },
    { id: "f_status", name: "Status", type: "select", options: [{ id: "o_open", name: "Open" }, { id: "o_done", name: "Done" }] },
    { id: "f_due", name: "Due", type: "date" },
    { id: "f_total", name: "Total", type: "money", currency: "SGD" },
    { id: "f_contact", name: "Contact", type: "text" },
  ],
};
export const view = { id: "v_orders_main", collection: "c_orders", layout: "table", fields: ["f_name", "f_status", "f_due", "f_total", "f_contact"], sort: [{ field: "f_due", dir: "asc" }], layouts: { board: { groupBy: "f_status" }, calendar: { date: "f_due" } } };
export const page = {
  id: "p_home", title: "Orders", icon: "box", kind: "home", order: "a", why: "open orders at a glance",
  data: { open: { collection: "c_orders", aggregate: { fn: "count" }, filter: { all: [{ field: "f_status", is: "o_open" }] } } },
  components: [
    { id: "root", component: "Page", children: ["stats", "orders", "add"] },
    { id: "stats", component: "StatRow", children: ["s_open"] },
    { id: "s_open", component: "Stat", label: "Open", value: { "@path": "/data/open" } },
    { id: "orders", component: "CollectionView", view: "v_orders_main" },
    { id: "add", component: "QuickAdd", collection: "c_orders", fields: ["f_name", "f_due", "f_total"] },
  ],
};

export const files = (extra: Record<string, unknown> = {}) =>
  Object.entries({ "collections/c_orders.json": orders, "views/v_orders_main.json": view, "pages/p_home.json": page, ...extra }).map(([path, v]) => ({ path, content: serialise(v) }));

export async function newEgg(seed = true): Promise<Egg> {
  const egg = await Egg.create(join(mkdtempSync(join(tmpdir(), "egg-test-")), "Test"), "Test");
  if (seed) { await egg.store.userEdit(files(), "Seed"); await egg.store.flush(); }
  return egg;
}

export const first = (egg: Egg): Hatchling => egg.definition.hatchlings.h_first!;
