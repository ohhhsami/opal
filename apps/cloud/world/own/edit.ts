// Changing the scene in Build (plan/36-own-worlds.md): adding a thing, taking one away, making another like it.
// A change goes into the scene on this page at once. `touched` only draws it, for a drag still under way; `commit`
// also remembers it for undo and saves it soon after.
import type { Effect, OwnScene, Rule } from "@egg/schema/own-world";
import { OWN_LIMITS } from "@egg/schema/own-world";
import { LISTS, copyOf, find, freshId, listOf, type Entity, type Kind, type Placed, type Ref } from "./model.ts";
import { pick, say, store } from "./store.ts";

let committed: () => void = () => undefined;
/** Build says what a finished change sets going: undo's memory, and the save. */
export const onCommit = (fn: () => void): void => { committed = fn; };
export const touched = (): void => say("scene", "edit");
export function commit(): void {
  say("scene", "edit");
  committed();
}

/** Whether there is room for one more of a kind. */
export const roomFor = (scene: OwnScene, kind: Kind): boolean => listOf(scene, kind).length < OWN_LIMITS[LISTS[kind]];

/** Adds a thing and picks it. False when the scene holds as many of its kind as it may. */
export function add(kind: Kind, entity: Entity): boolean {
  const scene = store.scene;
  if (!scene || !roomFor(scene, kind)) return false;
  listOf(scene, kind).push(entity);
  pick({ kind, id: entity.id });
  commit();
  return true;
}

/** Takes a thing away, with the effects that were on it. Rules that named it are left: they do nothing until it is named again. */
export function remove(ref: Ref): void {
  const scene = store.scene;
  if (!scene) return;
  const list = listOf(scene, ref.kind);
  const index = list.findIndex((e) => e.id === ref.id);
  if (index < 0) return;
  list.splice(index, 1);
  if (ref.kind !== "effect" && ref.kind !== "rule") scene.effects = scene.effects.filter((e) => e.target !== ref.id);
  if (store.picked?.id === ref.id) pick(null);
  commit();
}

/** A copy of a thing under a new name, moved by `by`, with copies of its effects. Null when there is no room. */
export function addCopy(kind: Kind, original: Entity, by: [number, number, number], effects: readonly Effect[] = []): Ref | null {
  const scene = store.scene;
  if (!scene || !roomFor(scene, kind)) return null;
  const copy = copyOf(original);
  copy.id = freshId(scene, kind);
  if ("at" in copy && Array.isArray((copy as Placed).at)) { const at = (copy as Placed).at; (copy as Placed).at = [at[0] + by[0], at[1] + by[1], at[2] + by[2]]; }
  listOf(scene, kind).push(copy);
  for (const effect of effects) if (roomFor(scene, "effect")) scene.effects.push({ ...copyOf(effect), id: freshId(scene, "effect"), target: copy.id });
  pick({ kind, id: copy.id });
  commit();
  return { kind, id: copy.id };
}
export const effectsOn = (scene: OwnScene, id: string): Effect[] => scene.effects.filter((e) => e.target === id);
export const picked = (): Entity | null => (store.scene ? find(store.scene, store.picked) : null);
export const newRule = (scene: OwnScene): Rule => ({ id: freshId(scene, "rule"), when: "zone_enter", do: "set_visible", from: scene.zones[0]?.id ?? null, to: null, key: null, afterMs: 0, visible: true });
