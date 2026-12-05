// Replay local changes on the newest scene. Vectors are single values, and scene entities have stable IDs.
import type { OwnScene } from "@egg/schema/own-world";
import { KINDS, listOf } from "./model.ts";

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

export function mergeScene(base: OwnScene, local: OwnScene, remote: OwnScene) {
  let conflict = false;
  function value(before: unknown, mine: unknown, theirs: unknown): unknown {
    if (equal(before, mine) || equal(mine, theirs)) return theirs;
    if (equal(before, theirs)) return mine;
    if (record(before) && record(mine) && record(theirs)) {
      const entries = [...new Set([...Object.keys(theirs), ...Object.keys(mine)])].map(key =>
        [key, value(before[key], mine[key], theirs[key])] as const);
      return Object.fromEntries(entries.filter(([, v]) => v !== undefined));
    }
    conflict = true;
    return theirs;
  }
  const scene: OwnScene = {
    settings: structuredClone(value(base.settings, local.settings, remote.settings)) as OwnScene["settings"],
    blocks: [], shapes: [], texts: [], spawns: [], screens: [], zones: [], rules: [], effects: [],
  };
  for (const kind of KINDS) {
    const before = new Map(listOf(base, kind).map(item => [item.id, item]));
    const mine = new Map(listOf(local, kind).map(item => [item.id, item]));
    const theirs = new Map(listOf(remote, kind).map(item => [item.id, item]));
    const output = listOf(scene, kind);
    for (const id of new Set([...theirs.keys(), ...mine.keys()])) {
      const item = value(before.get(id), mine.get(id), theirs.get(id));
      if (item !== undefined) output.push(structuredClone(item) as typeof output[number]);
    }
  }
  return { scene, conflict };
}
