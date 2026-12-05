// Saving as you go (plan/36-own-worlds.md): two seconds after the last change the scene is written whole, from the
// version it was read at. A newer revision is merged before retrying.
import type { Ctx } from "../ctx.ts";
import { putScene, type OwnError } from "./api.ts";
import { receiveRevision, refreshScene, whileSaving } from "./scene.ts";
import { mayBuild, store } from "./store.ts";

const AFTER_MS = 2000;
const AGAIN_MS = 6000;

export function createSaver(ctx: Ctx) {
  let timer = 0;
  let unsaved = false;
  let active: Promise<boolean> | null = null;
  const wait = (ms: number): void => {
    clearTimeout(timer);
    timer = window.setTimeout(() => { timer = 0; void save(); }, ms);
  };

  function save(): Promise<boolean> {
    if (active) return active;
    active = write().finally(() => { active = null; });
    return active;
  }

  async function write(): Promise<boolean> {
    clearTimeout(timer);
    timer = 0;
    const world = store.world, scene = store.scene, id = store.sceneId;
    if (!unsaved) return true;
    if (!world || !scene) return false;
    if (!mayBuild()) { unsaved = false; return true; }
    unsaved = false;
    const sent = structuredClone(scene);
    try {
      const kept = await whileSaving(putScene(world.id, id, { scene: sent, base: store.version, existing: true }));
      if (store.sceneId !== id) return true;
      if (kept.refused) {
        unsaved = true;
        ctx.toast(kept.problems[0]?.message ?? "Not saved", 6000);
        return false;
      }
      if (JSON.stringify(kept.scene) !== JSON.stringify(sent)) receiveRevision(kept, sent, ctx);
      else if (kept.version >= store.version) { store.baseline = kept.scene; store.version = kept.version; }
      if (unsaved && !timer) wait(AFTER_MS);
      return true;
    } catch (e) {
      if ((e as OwnError).status === 409) {
        if (store.sceneId === id) {
          unsaved = true;
          await refreshScene(id, ctx).catch((error: Error) => ctx.toast(error.message));
          wait(AFTER_MS);
        }
      } else if ((e as OwnError).status === 403) {
        unsaved = false;
        ctx.toast("Editing access ended");
      } else {
        unsaved = true;
        ctx.toast((e as Error).message);
        wait(AGAIN_MS);
      }
      return false;
    }
  }

  return {
    /** Something changed: save once it has been quiet for two seconds. */
    soon(): void { unsaved = true; wait(AFTER_MS); },
    /** Save now if there is anything to save: on leaving Build. */
    now: save,
    /** Wait for the current write and any edit made during it before leaving the page. */
    async flush(): Promise<boolean> {
      do {
        if (!await save()) return false;
      } while (unsaved);
      return true;
    },
    /** A scene read from the world is what is kept: there is nothing of the old one left to save. */
    forget(): void { unsaved = false; clearTimeout(timer); timer = 0; },
  };
}
