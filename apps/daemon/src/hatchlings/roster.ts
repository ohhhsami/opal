// Who is here, as Opal and the helpers are told it. Read from the definition every time it is asked, so a helper
// that joined, left, merged into another or took a new job shows as it is now (plan/06-hatchlings-and-bus.md).
import { charterOf, type Definition, type Hatchling, routinesOf } from "@egg/schema";

/** What is handed to it, in the owner's words, when its charter says more than its job. */
const handedOf = (h: Hatchling): string => (h.charter?.responsibility ?? "").replace(/\s+/g, " ").slice(0, 200);
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";

/** Up to this many, every one and its job is listed. Past it, ids and names only, and `helpers` finds a job. */
export const INLINE_ROSTER = 20;
const FOUND = 10;

type NameOf = (id: string) => string;

/** The others one hatchling may hand work to or talk to: for Opal the helpers, for a helper everyone else. */
export function othersOf(definition: Definition, self: Hatchling): Hatchling[] {
  return Object.values(definition.hatchlings).filter((x) => x.id !== self.id && (self.kind !== "first" || x.kind !== "first"));
}

function line(definition: Definition, h: Hatchling, nameOf: NameOf, job: boolean): string {
  const module = h.module ? definition.egg.modules.find((m) => m.id === h.module) : undefined;
  const of = h.module ? ` of ${module ? `${module.name}, ${h.module}` : h.module}` : "";
  const handed = handedOf(h);
  const cloud = h.runs === "cloud+local" ? cloudAccess(h) : "";
  return `${h.id} (${nameOf(h.id)}, ${h.kind}${of}${job ? `: ${h.job}${handed ? `; handed: ${handed}` : ""}` : ""})${cloud}`;
}

function cloudAccess(h: Hatchling) {
  const { levels } = charterOf(h);
  const web = h.scope.internet;
  const sites = levels.signin === "never" || levels["apps.read"] === "never" || !web ? "none" :
    web === true ? "any" : web.length ? "listed" : "none";
  return ` [cloud+local, apps.read ${levels["apps.read"]}, apps.change ${levels["apps.change"]}, saved sites ${sites}]`;
}

/** The list as it goes in a brief or a tool's description. */
export function roster(definition: Definition, list: Hatchling[], nameOf: NameOf): string {
  if (list.length <= INLINE_ROSTER) return list.map((h) => line(definition, h, nameOf, true)).join("; ");
  return `${list.length} here: ${list.map((h) => line(definition, h, nameOf, false)).join("; ")}. Find one by its job with helpers`;
}

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

/** The ones whose name, kind, module, job or routines share the most words with the query. */
export function findHelpers(definition: Definition, list: Hatchling[], query: string, nameOf: NameOf): Hatchling[] {
  const asked = [...new Set(words(query))];
  if (!asked.length) return list;
  const scored = list.map((h) => {
    const module = definition.egg.modules.find((m) => m.id === h.module)?.name ?? "";
    const text = words([h.id, nameOf(h.id), h.kind, h.module ?? "", module, h.job, handedOf(h), ...routinesOf(h).map((r) => `${r.name} ${r.do}`)].join(" "));
    return { h, score: asked.filter((w) => text.some((t) => t.startsWith(w) || w.startsWith(t))).length };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, FOUND).map((x) => x.h);
}

/** Searching the others by job, for when there are too many to list with their jobs. */
export function helpersTool(definition: () => Definition, self: Hatchling, nameOf: NameOf): EggTool {
  return {
    name: "helpers", readOnly: true, label: () => "looking for a helper",
    description: "Finds who is here now by what they do. Pass query: words for the job, module or subject. Leave it out for everyone with their job.",
    shape: { query: z.string().max(200).optional() },
    handler: async (a) => {
      const def = definition();
      const list = othersOf(def, self);
      const found = findHelpers(def, list, typeof a.query === "string" ? a.query : "", nameOf);
      if (!found.length) return `None matches. ${roster(def, list, nameOf)}.`;
      return found.map((h) => line(def, h, nameOf, true)).join("\n");
    },
  };
}
