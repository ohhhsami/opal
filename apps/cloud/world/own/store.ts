// What the page knows of the world of someone's own it is showing: the world, the scene being shown, who the
// person is to it, whether they are building or playing, what is picked, and the small state everyone agrees on.
// One of these for the page. A part hears of a change by `subscribe`; whoever makes one says so with `say`.
import type { OwnRole, OwnScene, OwnSend, OwnWorld } from "@egg/schema/own-world";
import type { Ref } from "./model.ts";

export type Mode = "play" | "build";
/**
 * What changed. `scene`: the scene document, with `edit` when Build changed it here and `read` when it came from
 * the world. `shared`: one key of the shared state, or all of it (no key). `mode`, `picked`, `world`: as named.
 */
export type What = "world" | "scene" | "shared" | "mode" | "picked";

export const store = {
  world: null as OwnWorld | null,
  waiting: [] as string[],
  role: "visit" as OwnRole,
  me: null as { id: string; name: string } | null,
  /** The scene shown, its document as it is now on this page, and the version last read or saved. */
  sceneId: "",
  scene: null as OwnScene | null,
  version: 0,
  baseline: null as OwnScene | null,
  mode: "play" as Mode,
  picked: null as Ref | null,
  shared: new Map<string, unknown>(),
  /** The world's clock less this computer's, in ms. */
  offset: 0,
  /** The world's time when its state was first heard, or 0 before. Rules do not fire for what happened earlier. */
  heardAt: 0,
  /** How a message goes to the world. Set once the line is known. */
  send: ((_message: OwnSend) => false) as (message: OwnSend) => boolean,
};

const listeners = new Set<(what: What, detail?: string) => void>();
export function subscribe(fn: (what: What, detail?: string) => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export function say(what: What, detail?: string): void {
  for (const fn of [...listeners]) fn(what, detail);
}

/** The world's time now, in ms. */
export const now = (): number => Date.now() + store.offset;
export const mayBuild = (): boolean => store.role === "owner" || store.role === "edit";
/** In Play a rule's changes show. In Build the scene is shown as it is written. */
export const sharedShown = (): ReadonlyMap<string, unknown> => (store.mode === "play" ? store.shared : EMPTY);
const EMPTY: ReadonlyMap<string, unknown> = new Map();

/** Sets a key of the shared state here, as the world will say it to everyone. */
export function applyShared(key: string, value: unknown): void {
  if (value === undefined) store.shared.delete(key);
  else store.shared.set(key, value);
  say("shared", key);
}
/** Asks the world to set a key. Shown here at once, except who is in a body: that is the world's to say. */
export function put(key: string, value: unknown): void {
  if (!key.startsWith("seat:") && JSON.stringify(store.shared.get(key)) !== JSON.stringify(value)) applyShared(key, value);
  store.send({ type: "own:put", key, value });
}
export function drop(key: string): void {
  if (!key.startsWith("seat:") && store.shared.has(key)) applyShared(key, undefined);
  store.send({ type: "own:drop", key });
}

export function pick(ref: Ref | null): void {
  if (store.picked?.kind === ref?.kind && store.picked?.id === ref?.id) return;
  store.picked = ref;
  say("picked");
}
export function setMode(mode: Mode): void {
  if (store.mode === mode) return;
  store.mode = mode;
  say("mode");
}
