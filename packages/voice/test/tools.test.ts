import { describe, expect, it } from "vitest";
import { ARRANGEMENTS, Card } from "@egg/schema";
import { DRAWER_CARD_KINDS, PAGE_TOOLS, PAGE_TOOL_NAMES, toCard, toContent } from "../src/tools.ts";
import { buildSessionConfig } from "../src/session.ts";

const ALLOWED = new Set(["type", "description", "enum", "properties", "required", "additionalProperties", "items", "anyOf"]);

/** The strict subset: closed objects with every property required, and no keywords outside the supported set. */
function checkStrict(schema: unknown, path: string): void {
  expect(schema && typeof schema === "object" && !Array.isArray(schema), path).toBe(true);
  const s = schema as Record<string, unknown>;
  for (const key of Object.keys(s)) expect(ALLOWED.has(key), `${path}: ${key}`).toBe(true);
  expect("type" in s || "anyOf" in s, `${path}: type`).toBe(true);
  const types = Array.isArray(s.type) ? s.type : [s.type];
  if (types.includes("object")) {
    const properties = s.properties as Record<string, unknown>;
    expect(s.additionalProperties, `${path}: additionalProperties`).toBe(false);
    expect(s.required, `${path}: required`).toEqual(Object.keys(properties));
    for (const [key, value] of Object.entries(properties)) checkStrict(value, `${path}.${key}`);
  }
  if (types.includes("array")) checkStrict(s.items, `${path}[]`);
  if (Array.isArray(s.anyOf)) s.anyOf.forEach((option, i) => checkStrict(option, `${path}|${i}`));
}

const nulls = { title: null, text: null, query: null, fields: null, columns: null, rows: null, chart: null, mermaid: null, url: null, view: null, layout: null, html: null, sources: null };

describe("page tools", () => {
  it("are the plan's table, as strict function tools", () => {
    expect(PAGE_TOOL_NAMES).toEqual([
      "add_card", "picture", "update_card", "connect", "move_card", "remove_card", "arrange", "undo",
      "open", "find", "read", "fill_field", "select_option",
      "app_status", "ask_thinker", "offer_handoff", "answer_handoff", "give_floor", "promote_card", "ask_user",
    ]);
    for (const tool of PAGE_TOOLS) {
      expect(tool.type).toBe("function");
      expect(tool.strict).toBe(true);
      expect(tool.description.length).toBeGreaterThan(0);
      expect((tool.parameters as { type: string }).type).toBe("object");
      checkStrict(tool.parameters, tool.name);
    }
  });

  it("offer the fixed card kinds and arrangement templates", () => {
    const add = PAGE_TOOLS.find((t) => t.name === "add_card")!.parameters as { properties: { kind: { enum: string[] } } };
    expect(add.properties.kind.enum).toEqual(["note", "table", "chart", "diagram", "image", "view", "embed"]);
    expect(add.properties.kind.enum).toEqual([...DRAWER_CARD_KINDS]);
    const arrange = PAGE_TOOLS.find((t) => t.name === "arrange")!.parameters as { properties: { template: { enum: string[] } } };
    expect(arrange.properties.template.enum).toEqual([...ARRANGEMENTS]);
  });

  it("survive a JSON round trip", () => {
    expect(JSON.parse(JSON.stringify(PAGE_TOOLS))).toEqual(PAGE_TOOLS);
  });
});

describe("toCard", () => {
  const ok = (draft: unknown) => expect(Card.safeParse({ id: "card_1", ...(draft as object) }).success).toBe(true);

  it("normalises a note placed beside another card", () => {
    const card = toCard({ kind: "note", content: { ...nulls, title: "Idea", text: "Try a weekly review." }, next_to: "card_1", side: "below" });
    expect(card).toEqual({ kind: "note", content: { title: "Idea", text: "Try a weekly review." }, nextTo: "card_1", side: "below" });
    ok(card);
  });

  it("turns a flattened query into a query spec", () => {
    const query = {
      collection: "c_orders",
      where: [{ field: "f_status", op: "is", value: "open" }, { field: "f_due", op: "within", value: "this-week" }],
      sort: [{ field: "f_due", dir: "asc" }],
      group: "f_status",
      aggregate: { fn: "count", field: null },
      search: null,
      limit: 20,
    };
    const card = toCard({ kind: "chart", content: { ...nulls, chart: "bar", query }, next_to: null, side: null });
    expect(card).toEqual({
      kind: "chart",
      content: {
        chart: "bar",
        query: {
          collection: "c_orders",
          filter: { all: [{ field: "f_status", is: "open" }, { field: "f_due", within: "this-week" }] },
          sort: [{ field: "f_due", dir: "asc" }],
          group: "f_status",
          aggregate: { fn: "count" },
          limit: 20,
        },
      },
    });
    ok(card);
  });

  it("builds a live view from a query, or keeps a saved view id", () => {
    const built = toCard({ kind: "view", content: { ...nulls, query: { collection: "c_orders", where: null, sort: null, group: null, aggregate: null, search: null, limit: null }, fields: ["f_name"], layout: "list" }, next_to: null, side: null });
    expect(built.content.view).toMatchObject({ collection: "c_orders", layout: "list", fields: ["f_name"] });
    expect(built.content.query).toBeUndefined();
    ok(built);
    expect(toCard({ kind: "view", content: { ...nulls, view: "v_open_orders" }, next_to: null, side: null }).content.view).toBe("v_open_orders");
  });

  it("refuses bad calls with a short message", () => {
    expect(() => toCard({ kind: "poster", content: nulls })).toThrow(/kind must be one of/);
    expect(() => toCard({ kind: "diagram", content: nulls })).toThrow("a diagram card needs mermaid");
    expect(() => toCard({ kind: "table", content: { ...nulls, query: { collection: "orders", where: null, sort: null, group: null, aggregate: null, search: null, limit: null } } })).toThrow(/collection/);
    expect(() => toCard({ kind: "choice", content: nulls })).toThrow(/kind must be one of/);
  });

  it("drops nulls for update_card", () => {
    expect(toContent({ ...nulls, title: "Renamed" })).toEqual({ title: "Renamed" });
  });
});

describe("session config", () => {
  it("starts the speaker and Responses drawer with the same current Apps facts", () => {
    const appFacts = "Gmail is connected through a saved website sign-in. Sign-in version: replacement.";
    const session = buildSessionConfig({ appFacts, resume: [{ role: "assistant", text: "Gmail was removed." }] });
    expect(session.instructions).toContain(appFacts);
    expect("responses" in session.delegation && session.delegation.responses.instructions).toContain(appFacts);
  });

  it("distinguishes an inbox lookup from correcting a connection in both voice models", () => {
    const session = buildSessionConfig();
    const drawer = "responses" in session.delegation && session.delegation.responses.instructions;
    for (const prompt of [session.instructions, drawer]) {
      expect(prompt).toMatch(/ask_thinker once.*user's words.*Check email.*Gmail.*only connected mail service/);
      expect(prompt).toMatch(/I have Gmail connected.*app_status/);
      expect(prompt).toContain("Never deny a saved connection or restart pending work");
      expect(prompt).toMatch(/computer starting.*pending/);
    }
    expect(PAGE_TOOLS.find(t => t.name === "ask_thinker")?.description).toContain("checking email");
    expect(PAGE_TOOLS.find(t => t.name === "app_status")?.description).toContain("without reading app contents");
  });

  it("defaults to Responses delegation with the page tools", () => {
    const session = buildSessionConfig({ hatchlingName: "Pip", eggSummary: "Orders and suppliers for a bakery." });
    expect(session.model).toBe("gpt-live-1.1");
    expect(session.instructions).toContain("Pip");
    expect(session.instructions).toContain("16 words");
    expect(session.instructions).toContain("ask_user");
    expect(session.instructions).toContain("at most once per user turn");
    expect(session.instructions).toContain("Saved website sign-ins count as connected");
    expect(session.instructions).not.toContain("say it is under way");
    expect(session.instructions).toContain("bakery");
    expect(session.instructions.length).toBeLessThan(1500);
    expect(session.delegation).toMatchObject({ type: "responses", responses: { model: "gpt-6-luna", tools: PAGE_TOOLS, tool_choice: "auto" } });
    expect("responses" in session.delegation && session.delegation.responses.instructions).toContain("After a successful ask_thinker, stop silently");
    expect("input" in session).toBe(false);
    expect("audio" in session).toBe(false);
    expect(JSON.parse(JSON.stringify(session))).toEqual(session);
  });

  it("supports client delegation, a voice, and resuming", () => {
    const resume = [{ role: "user" as const, text: "what is due today" }, { role: "assistant" as const, text: "Three orders." }, { role: "user" as const, text: "  " }];
    const session = buildSessionConfig({ delegation: "client", voice: "cedar", model: "gpt-live-1", resume });
    expect(session.delegation).toEqual({ type: "client", acknowledgement_delay_ms: 800 });
    expect(session.audio).toEqual({ output: { voice: "cedar" } });
    expect(session.input).toEqual([
      { type: "message", role: "user", content: [{ type: "input_text", text: "what is due today" }] },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: "Three orders." }] },
    ]);
  });

  it("keeps the newest 128 turns", () => {
    const resume = Array.from({ length: 300 }, (_, i) => ({ role: "user" as const, text: `turn ${i}` }));
    const input = buildSessionConfig({ resume }).input!;
    expect(input).toHaveLength(128);
    expect(input.at(-1)!.content[0]!.text).toBe("turn 299");
  });
});
