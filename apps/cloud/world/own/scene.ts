// A world of someone's own, read and drawn (plan/36-own-worlds.md). This part reads the world and the scene a visit
// starts in, draws them, keeps what everyone agrees on as the world says it, and reads again when the world says
// something was written. The other parts of this mode use what it exports: the store, and what is under a pointer.
import type * as THREE from "three";
import type { OwnSend, OwnTell } from "@egg/schema/own-world";
import type { WorldSend, WorldTell } from "@egg/schema/world";
import { appearance } from "../appearance.ts";
import { tellEgg } from "../api.ts";
import type { Ctx, Services } from "../ctx.ts";
import { getScene, getWorld } from "./api.ts";
import { createBox } from "./box.ts";
import { createDrawn, type Drawn, type Hit } from "./drawn.ts";
import type { Anchor } from "./effects.ts";
import { bodySize, boxOf } from "./model.ts";
import { applyShared, now, say, sharedShown, store, subscribe } from "./store.ts";

export { applyShared, drop, mayBuild, now, pick, put, say, setMode, sharedShown, store, subscribe } from "./store.ts";
export type { Hit } from "./drawn.ts";

let drawn: Drawn | null = null;
/** What is under a point of the window: a built thing, or the floor. For Build. */
export const pickAt = (clientX: number, clientY: number): Hit | null => drawn?.pickAt(clientX, clientY) ?? null;
export const rayAt = (clientX: number, clientY: number): THREE.Ray | null => drawn?.rayAt(clientX, clientY) ?? null;
/** Where a thing is now, and how large: the returned place is only good until the next call. */
export const anchorOf = (id: string): Anchor | null => drawn?.anchorOf(id) ?? null;

/** Something written is being saved from this page: reading again waits for it, so the page does not read its own save. */
let saving: Promise<unknown> | null = null;
export function whileSaving<T>(work: Promise<T>): Promise<T> {
  const mine = work.catch(() => undefined).finally(() => { if (saving === mine) saving = null; });
  saving = mine;
  return work;
}

let world = "";
/** Reads the world itself again: its name, who may build, its scenes. */
export async function readWorld(): Promise<void> {
  const seen = await getWorld(world);
  store.world = seen.world;
  store.role = seen.role;
  store.me = seen.me;
  document.title = seen.world.name;
  say("world");
}
/** Reads a scene and shows it. The view stays where it is. */
export async function readScene(id: string): Promise<void> {
  const read = await getScene(world, id);
  store.sceneId = id;
  store.scene = read.scene;
  store.version = read.version;
  say("scene", "read");
}
/** The scene the world says is running, if it is one this world has. */
export function runningScene(): { id: string; at: number } | null {
  const running = store.shared.get("scene") as { id?: unknown; at?: unknown } | undefined;
  if (!running || typeof running.id !== "string" || typeof running.at !== "number") return null;
  return store.world?.scenes.some((s) => s.id === running.id) ? { id: running.id, at: running.at } : null;
}

export function init(ctx: Ctx): void {
  if (!ctx.own) return;
  world = ctx.own;
  const view = createDrawn(ctx);
  drawn = view;
  const box = createBox(ctx);
  store.send = (message: OwnSend): boolean => (ctx.use as Partial<Services>).net?.send(message as unknown as WorldSend) ?? false;

  let stale = true;
  appearance.addEventListener("change", () => { stale = true; });
  subscribe(() => { stale = true; });
  ctx.frame((dt, t) => {
    if (!store.world || !store.scene) return;
    if (stale) {
      stale = false;
      box.draw(store.world, store.scene.settings, store.mode === "build");
      view.sync(store.scene, { build: store.mode === "build", shared: sharedShown() });
    }
    view.frame(dt, t, now(), sharedShown());
  });

  // In Play the scene shown is the one the world says is running. Whoever builds stays on the scene they are building.
  let reading = "";
  const follow = (): void => {
    const running = runningScene();
    if (store.mode !== "play" || !running || running.id === store.sceneId || running.id === reading) return;
    reading = running.id;
    void readScene(running.id).catch((e: unknown) => ctx.toast((e as Error).message)).finally(() => { reading = ""; });
  };
  subscribe((what, detail) => { if ((what === "shared" && (detail === undefined || detail === "scene")) || what === "mode") follow(); });

  ctx.on("tell", (told: WorldTell) => {
    const m = told as unknown as OwnTell;
    if (m.type === "own:state") {
      store.shared = new Map(Object.entries(m.state ?? {}));
      store.offset = m.now - Date.now();
      store.heardAt = m.now;
      say("shared");
    } else if (m.type === "own:set") applyShared(m.key, m.value);
    else if (m.type === "own:gone") applyShared(m.key, undefined);
    else if (m.type === "own:changed") {
      void (async () => {
        await saving;
        // The world itself, or its list of scenes. A scene of this page's own saving is already what is shown.
        if (m.scene === null || m.scene !== store.sceneId) await readWorld();
        else if (m.version > store.version) await readScene(store.sceneId);
      })().catch((e: unknown) => ctx.toast((e as Error).message));
    }
  });

  void (async () => {
    try {
      await readWorld();
      const w = store.world!;
      await readScene(runningScene()?.id ?? w.start);
      const b = boxOf(w);
      ctx.me.limits = { minX: b.minX + 1, maxX: b.maxX - 1, minY: 0, maxY: Math.max(8, b.maxY - 6), minZ: b.minZ + 1, maxZ: b.maxZ - 1 };
      // The person arrives in the air a little behind the first body, looking at it. A body with no turn looks along -z.
      const first = store.scene?.spawns[0];
      const l = ctx.me.limits;
      const clampTo = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
      if (first) {
        const tall = bodySize(first.scale).y;
        ctx.me.pos.set(clampTo(first.at[0] + Math.sin(first.turn) * 16, l.minX, l.maxX), clampTo(first.at[1] + tall / 2 + 2, l.minY, l.maxY), clampTo(first.at[2] + Math.cos(first.turn) * 16, l.minZ, l.maxZ));
        ctx.me.yaw = first.turn;
      } else ctx.me.pos.set(0, clampTo(8, l.minY, l.maxY), clampTo(b.maxZ * 0.5, l.minZ, l.maxZ));
      ctx.me.pitch = -0.34;
      // Further back than in the shared world: here the person is looking at what is built, not at themselves.
      ctx.me.radius = 44;
    } catch (e) {
      ctx.toast((e as Error).message, 8000);
    } finally {
      delete document.body.dataset.loading;
      tellEgg({ type: "egg:world-ready" });
    }
  })();
}
