import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { checkFiles, tidyList } from "../src/index.ts";

const root = (...children: string[]) => ({ id: "root", component: "Page", children });
const trips = { id: "c_trips", name: "Trips", title: "f_name", module: "travel", fields: [{ id: "f_name", name: "Trip", type: "text" }] };
const habits = { id: "c_habits", name: "Habits", title: "f_name", module: "health", fields: [{ id: "f_name", name: "What", type: "text" }] };
const plain = (id: string, title: string, module: string, extra: Record<string, unknown> = {}) => ({ id, title, kind: "page", module, data: {}, components: [root("h"), { id: "h", component: "Heading", text: title }], ...extra });
const files = (pages: Record<string, unknown>[], modules = [{ id: "health", name: "Health" }, { id: "travel", name: "Travel" }]) => Object.fromEntries(Object.entries({
  "egg.json": { name: "T", format: 1, modules },
  "collections/c_trips.json": trips,
  "collections/c_habits.json": habits,
  ...Object.fromEntries(pages.map((p) => [`pages/${p.id}.json`, p])),
}).map(([k, v]) => [k, serialise(v)]));
const items = { c_trips: ["Valencia beach and city week", "Tokyo city week", "Sydney, Australia"], c_habits: ["Brisk walk"] };
const overview = plain("p_travel", "Travel", "travel", { kind: "home" });
const rulesFor = (pages: Record<string, unknown>[], extra: Record<string, unknown>[] = []) => {
  const base = checkFiles(files(pages), { author: "user" }).definition;
  return checkFiles(files([...pages, ...extra]), { author: "hatchling", base, items }).errors.filter((e) => e.rule === "one-page-per-item").map((e) => e.file);
};

describe("one page per item, by name", () => {
  it("rejects a new page named after a record, whatever its layout", () => {
    expect(rulesFor([overview], [plain("p_au", "Australia trip", "travel")])).toEqual(["pages/p_au.json"]);
  });

  it("rejects one more page of the same kind beside another, with no record to match", () => {
    expect(rulesFor([overview, plain("p_lisbon", "Lisbon trip", "travel")], [plain("p_rome", "Rome trip", "travel")])).toEqual(["pages/p_rome.json"]);
  });

  it("lets real pages through", () => {
    expect(rulesFor([overview], [plain("p_pack", "Packing", "travel"), plain("p_list", "Trips", "travel"), plain("p_sched", "Schedule", "health")])).toEqual([]);
  });

  it("lists what an old egg still breaks, so the hatchling tidies it", () => {
    const old = [{ id: "p_home", title: "Home", kind: "home", data: {}, components: [root("h"), { id: "h", component: "Heading", text: "Home" }] }, plain("p_val", "Valencia trip", "travel"), plain("p_tok", "Tokyo trip", "travel")];
    const def = checkFiles(files(old), { author: "user" }).definition;
    const lines = tidyList(def, items).map((t) => t.line).join("\n");
    expect(lines).toContain("p_home \"Home\" is a home page outside any module");
    expect(lines).toContain("Travel has no overview");
    expect(lines).toContain("p_tok \"Tokyo trip\", p_val \"Valencia trip\" are items");
    // With one module, the old home is that module's overview, and nothing is listed.
    const one = checkFiles(files([old[0]!], [{ id: "health", name: "Health" }]), { author: "user" }).definition;
    expect(tidyList(one, items)).toEqual([]);
  });
});
