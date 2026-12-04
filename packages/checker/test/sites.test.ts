import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { checkFiles, tidyList } from "../src/index.ts";

const root = (...children: string[]) => ({ id: "root", component: "Page", children });
const classes = { id: "c_classes", name: "Classes", title: "f_name", module: "studio", fields: [{ id: "f_name", name: "Class", type: "text" }] };
const view = { id: "v_classes", name: "Classes", collection: "c_classes", layout: "table", fields: ["f_name"] };
const overview = { id: "p_studio", title: "Studio overview", kind: "home", module: "studio", why: "the studio at a glance", data: {}, components: [root("h"), { id: "h", component: "Heading", text: "Studio" }] };
const site = (data: Record<string, unknown> = { classes: { collection: "c_classes" } }) => ({ id: "p_site", title: "Studio site", kind: "page", module: "studio", why: "the public website", data, components: [root("site"), { id: "site", component: "Embed", site: "p_site" }] });
const list = { id: "p_classes", title: "Classes", kind: "page", module: "studio", why: "the classes the site lists", data: {}, components: [root("v", "add"), { id: "v", component: "CollectionView", view: "v_classes" }, { id: "add", component: "QuickAdd", collection: "c_classes", fields: ["f_name"] }] };
const files = (pages: Record<string, unknown>[]) => Object.fromEntries(Object.entries({
  "egg.json": { name: "T", format: 1, modules: [{ id: "studio", name: "Studio", why: "the pottery studio" }] },
  "collections/c_classes.json": classes,
  "views/v_classes.json": view,
  ...Object.fromEntries(pages.map((p) => [`pages/${p.id}.json`, p])),
}).map(([k, v]) => [k, serialise(v)]));
const rules = (pages: Record<string, unknown>[], before?: Record<string, unknown>[]) => {
  const base = before ? checkFiles(files(before), { author: "user" }).definition : undefined;
  return checkFiles(files(pages), { author: "hatchling", base }).errors.map((e) => `${e.file} ${e.rule}`);
};

describe("a website's data has an Egg page", () => {
  it("rejects a website that reads a collection no page of blocks shows", () => {
    expect(rules([overview, site()], [overview])).toEqual(["pages/p_site.json site-data-page"]);
  });

  it("passes once a page lists the collection, by a view or a block that names it", () => {
    expect(rules([overview, site(), list], [overview])).toEqual([]);
    const adds = { ...list, components: [root("add"), list.components[2]] };
    expect(rules([overview, site(), adds], [overview])).toEqual([]);
  });

  it("lets a website with no Egg data through", () => {
    expect(rules([overview, site({})], [overview])).toEqual([]);
  });

  it("rejects removing the page a website's data is changed on", () => {
    expect(rules([overview, site()], [overview, site(), list])).toEqual(["pages/p_site.json site-data-page"]);
  });

  it("does not block an old egg for it, and lists it to tidy", () => {
    expect(rules([overview, site()], [overview, site()])).toEqual([]);
    const def = checkFiles(files([overview, site()]), { author: "user" }).definition;
    expect(tidyList(def).map((t) => t.line).join("\n")).toContain("Studio site is a website that reads Classes, and no Opal page shows it");
  });
});
