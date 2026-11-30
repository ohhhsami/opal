// Saving as you go (plan/36-own-worlds.md): two seconds after the last change the scene is written whole, from the
// version it was read at. If someone else wrote it first the world refuses, and the page reads theirs.
import type { OwnScene } from "@egg/schema/own-world";
import type { Ctx } from "../ctx.ts";
import { putScene, type OwnError } from "./api.ts";
import { readScene, whileSaving } from "./scene.ts";
import { say, store } from "./store.ts";

const AFTER_MS = 2000;
const AGAIN_MS = 6000;

export function createSaver(ctx: Ctx) {
  let timer = 0;
  let unsaved = false, busy = false;
  const wait = (ms: number): void => { clearTimeout(timer); timer = window.setTimeout(() => void save(), ms); };

  async function save(): Promise<void> {
    clearTimeout(timer);
    timer = 0;
    const world = store.world, scene = store.scene, id = store.sceneId;
    if (!unsaved || busy || !world || !scene) return;
    busy = true;
    unsaved = false;
    const sent = JSON.stringify(scene);
    try {
      const kept = await whileSaving(putScene(world.id, id, { scene: JSON.parse(sent) as OwnScene, base: store.version }));
      if (store.sceneId !== id) return;
      if (kept.refused) { ctx.toast(kept.problems[0]?.message ?? "Not saved", 6000); return; }
      store.version = kept.version;
      // The world brought something into line: show what it kept, unless more has changed here since.
      if (kept.problems.length > 0 && !unsaved && JSON.stringify(store.scene) === sent) { store.scene = kept.scene; say("scene", "read"); }
    } catch (e) {
      if ((e as OwnError).status === 409) {
        ctx.toast("Someone else changed it");
        if (store.sceneId === id) await readScene(id).catch(() => undefined);
      } else {
        unsaved = true;
        ctx.toast((e as Error).message);
        wait(AGAIN_MS);
      }
    } finally {
      busy = false;
      if (unsaved && !timer) wait(AFTER_MS);
    }
  }

  return {
    /** Something changed: save once it has been quiet for two seconds. */
    soon(): void { unsaved = true; wait(AFTER_MS); },
    /** Save now if there is anything to save: on leaving Build. */
    now: (): Promise<void> => save(),
    /** A scene read from the world is what is kept: there is nothing of the old one left to save. */
    forget(): void { unsaved = false; clearTimeout(timer); timer = 0; },
  };
}
