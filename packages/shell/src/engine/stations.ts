import { Euler, Quaternion, Vector3 } from "three";
import type { Level } from "../types.ts";
import { D_FOCUS, INNER_PITCH, ROOM_PITCH } from "./constants.ts";

/** A place the camera rests. Panels are laid out in its frame; `origin` is where they fold to. */
export type Station = { pos: Vector3; quat: Quaternion; origin: Vector3 };

const quatFor = (pitch: number) => new Quaternion().setFromEuler(new Euler(-pitch, 0, 0));
const forward = (pitch: number) => new Vector3(0, -Math.sin(pitch), -Math.cos(pitch));

const ROOM: Station = { pos: new Vector3(0, 2.15, 8.1), quat: quatFor(ROOM_PITCH), origin: new Vector3(0, 0.6, 5.5) };
/** How far along its view the camera is from the back row, where the nest, the TVs and the boards stand. */
export const BACK_ROW = Math.sin(ROOM_PITCH) * 2.15 + Math.cos(ROOM_PITCH) * 9;

/** Maps the navigation tree to places in the room. Depth follows the tree; siblings sit side by side. */
export class Stations {
  private moduleKey = "";
  private anchor = new Vector3();
  private pages = new Map<string, number>();
  private pageKey = "";
  /** Where the room's camera centres, and how far it has drawn back to fit everything in (life/layout.ts). */
  private fit = { cx: 0, zoom: 1 };

  /** True when the room's framing changed. */
  fitRoom(view: { cx: number; zoom: number }): boolean {
    if (Math.abs(view.cx - this.fit.cx) < 1e-3 && Math.abs(view.zoom - this.fit.zoom) < 1e-3) return false;
    this.fit = { ...view };
    return true;
  }

  /** The room, panned to `cx` and drawn back along the view so the back row shows `zoom` times as wide. */
  private room(): Station {
    const back = forward(ROOM_PITCH).negate().multiplyScalar((this.fit.zoom - 1) * BACK_ROW);
    return { pos: ROOM.pos.clone().add(back).setX(this.fit.cx), quat: ROOM.quat, origin: ROOM.origin.clone().setX(this.fit.cx) };
  }

  resolve(level: Level, key: string, objectAt: (id: string) => Vector3 | undefined, dir: number): Station {
    if (level === "room") return this.room();
    if (level === "module") {
      this.moduleKey = key;
      this.anchor.copy(objectAt(key) ?? new Vector3());
      this.pageKey = "";
      return this.inner(0, 0);
    }
    if (level === "page") {
      const at = objectAt(key);
      if (!this.moduleKey && at) this.anchor.copy(at);
      this.pageKey = key;
      return this.inner(1, this.pageIndex(key, dir));
    }
    return this.inner(1, this.pageKey ? this.pageIndex(this.pageKey, 0) : 0);
  }

  private pageIndex(key: string, dir: number): number {
    const id = `${this.moduleKey}/${key}`;
    const known = this.pages.get(id);
    if (known !== undefined) return known;
    const mine = [...this.pages.entries()].filter(([k]) => k.startsWith(`${this.moduleKey}/`)).map(([, v]) => v);
    const next = mine.length === 0 ? 0 : dir < 0 ? Math.min(...mine) - 1 : Math.max(...mine) + 1;
    this.pages.set(id, next);
    return next;
  }

  private inner(depth: number, index: number): Station {
    const f = forward(INNER_PITCH);
    const centre = new Vector3(this.anchor.x + index * 3, 1.5, this.anchor.z + 0.3 - depth);
    return {
      pos: centre.clone().addScaledVector(f, -D_FOCUS),
      quat: quatFor(INNER_PITCH),
      origin: new Vector3(this.anchor.x, 0.5, this.anchor.z),
    };
  }
}
