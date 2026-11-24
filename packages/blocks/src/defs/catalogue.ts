// Generated from the block schemas: the A2UI catalogue file, and the short catalogue a hatchling reads.
import { z } from "zod";
import { A2UI_VERSION, EGG_CATALOG_ID } from "@egg/schema";
import { FUNCTIONS } from "./actions.ts";
import { allBlocks, type BlockDef, type Family } from "./define.ts";
import type { Prop } from "./props.ts";

const COMMON = "common_types.json#/$defs/";

function propSchema(p: Prop): unknown {
  const m = p.meta;
  switch (m.kind) {
    case "bound": return { $ref: `${COMMON}DataBinding` };
    case "children": return { $ref: `${COMMON}ChildList` };
    case "child": return { $ref: `${COMMON}ComponentId` };
    case "action": return { $ref: `${COMMON}Action` };
    case "items": return { type: "array", maxItems: m.max, items: { type: "object", additionalProperties: false, properties: Object.fromEntries(Object.entries(m.shape).map(([k, v]) => [k, propSchema(v)])), required: Object.entries(m.shape).filter(([, v]) => !v.isOptional).map(([k]) => k) } };
    case "text": return { type: "string", description: `At most ${m.maxWords} words` };
    case "oneOf": return { type: "string", enum: [...m.options] };
    default: {
      const s = z.toJSONSchema(p.isOptional ? (p.schema as z.ZodOptional<z.ZodType>).unwrap() : p.schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
      delete s.$schema;
      return s;
    }
  }
}

/** The A2UI 1.0 catalogue document for Egg's closed vocabulary. */
export function a2uiCatalogue(): Record<string, unknown> {
  const components: Record<string, unknown> = {};
  for (const b of allBlocks()) {
    components[b.name] = {
      type: "object",
      description: `${b.oneLine}. Use when: ${b.useWhen}.${b.notFor ? ` Not for: ${b.notFor}.` : ""}`,
      properties: { component: { const: b.name }, ...Object.fromEntries(Object.entries(b.props).map(([k, p]) => [k, propSchema(p)])) },
      required: ["component", ...Object.entries(b.props).filter(([, p]) => !p.isOptional).map(([k]) => k)],
      ...(b.allowedParents ? { allowedParents: b.allowedParents } : {}),
    };
  }
  const functions: Record<string, unknown> = {};
  for (const [name, f] of Object.entries(FUNCTIONS)) {
    const args = z.toJSONSchema(f.args, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
    delete args.$schema;
    functions[name] = { description: f.describe, returnType: "void", allowedCallers: "rendererOnly", properties: { "@call": { const: name }, args } };
  }
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: EGG_CATALOG_ID,
    catalogId: EGG_CATALOG_ID,
    protocolVersion: A2UI_VERSION,
    title: "Egg",
    description: "Egg's closed vocabulary of quiet blocks.",
    instructions: "Place blocks and fill typed props. Bind data by path. Never write styling, HTML or code. Labels and data only.",
    components,
    functions,
    $defs: {
      anyComponent: { oneOf: Object.keys(components).map((n) => ({ $ref: `#/components/${n}` })), discriminator: { propertyName: "component" } },
      anyFunction: { oneOf: Object.keys(functions).map((n) => ({ $ref: `#/functions/${n}` })) },
    },
  };
}

function sig(p: Prop): string {
  const m = p.meta;
  switch (m.kind) {
    case "text": return `text≤${m.maxWords}w`;
    case "bound": return `@path ${m.type}`;
    case "oneOf": return m.options.length > 9 ? `one of ${m.options.length} names` : m.options.join("|");
    case "bool": return "true|false";
    case "number": return `number${m.min !== undefined || m.max !== undefined ? ` ${m.min ?? ""}..${m.max ?? ""}` : ""}`;
    case "collection": return "collection id";
    case "view": return "view id";
    case "page": return "page id";
    case "hatchling": return "hatchling id";
    case "icon": return "icon name";
    case "field": return m.many ? "[field id]" : "field id";
    case "children": return "[child id]";
    case "child": return "child id";
    case "action": return `{functionCall:{"@call": ${Object.keys(FUNCTIONS).join("|")}, args}}`;
    case "items": return `[{${Object.entries(m.shape).map(([k, v]) => `${k}${v.isOptional ? "?" : ""}: ${sig(v)}`).join(", ")}}]`;
    case "raw": return m.note;
  }
}

const line = (b: BlockDef) =>
  `${b.name}(${Object.entries(b.props).map(([k, p]) => `${k}${p.isOptional ? "?" : ""}: ${sig(p)}`).join(", ")}) — ${b.oneLine}. Use when: ${b.useWhen}.${b.notFor ? ` Not for: ${b.notFor}.` : ""}${b.allowedParents ? ` Only inside: ${b.allowedParents.join(", ")}.` : ""}`;

/** One line per block: signature, one-liner, use when, not for. Optionally one family. */
export function shortCatalogue(family?: Family): string {
  const blocks = allBlocks().filter((b) => !family || b.family === family);
  const families = [...new Set(blocks.map((b) => b.family))];
  const body = families.map((f) => `## ${f}\n${blocks.filter((b) => b.family === f).map(line).join("\n")}`).join("\n\n");
  const fns = Object.entries(FUNCTIONS).map(([n, f]) => `${n} — ${f.describe}`).join("\n");
  return family ? body : `${body}\n\n## functions (for action props)\n${fns}`;
}
