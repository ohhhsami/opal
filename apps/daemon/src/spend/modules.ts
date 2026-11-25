// Which modules a change to the definition touched, so a run's cost can be put against what it built.
import { type Definition, pageModule } from "@egg/schema";

/** Each module as one string: everything in the definition that belongs to it. */
export function moduleSigs(definition: Definition): Map<string, string> {
  const parts = new Map<string, string[]>(definition.egg.modules.map((m) => [m.id, [JSON.stringify(m)]]));
  const put = (module: string | undefined, thing: unknown) => { if (module) parts.get(module)?.push(JSON.stringify(thing)); };
  for (const c of Object.values(definition.collections)) put(c.module, c);
  for (const v of Object.values(definition.views)) put(definition.collections[v.collection]?.module, v);
  for (const p of Object.values(definition.pages)) put(pageModule(definition, p), p);
  return new Map([...parts].map(([id, list]) => [id, list.sort().join("\n")]));
}

/** The modules that are new or different since `before` was taken. */
export function modulesTouched(before: Map<string, string>, after: Definition): string[] {
  return [...moduleSigs(after)].filter(([id, sig]) => before.get(id) !== sig).map(([id]) => id);
}
