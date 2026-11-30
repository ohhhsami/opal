// A scene's rules: when something happens, do something (plan/36-own-worlds.md). They run on every page, against
// the world's clock. What a rule does to the person who set it off happens here. What it does to the world is
// written to the shared state, and every page draws it from there, so everyone sees the same.
//
// The scene starting, a time after it, and everyone being ready are seen by every page at once: each writes the
// same thing, worked out from the shared start time, so writing it many times is writing it once.
import type { OwnScene, Rule, Vec, Zone } from "@egg/schema/own-world";
import type { V3 } from "./model.ts";
import type { Move } from "./motion.ts";
import { written } from "./template.ts";

/** A page that comes in late does not do again what was due before it came, beyond this many ms. */
export const LATE_MS = 1500;

export const keyName = (key: string): string => (key === " " || key.toLowerCase() === "spacebar" ? "space" : key.toLowerCase());
/** Whether a point is in a zone. A zone is never turned. */
export const inZone = (zone: Pick<Zone, "at" | "size">, p: V3): boolean =>
  Math.abs(p.x - zone.at[0]) <= zone.size[0] / 2 && Math.abs(p.y - zone.at[1]) <= zone.size[1] / 2 && Math.abs(p.z - zone.at[2]) <= zone.size[2] / 2;

/** Everyone in a body has said they are ready, and someone is in one. */
export function allReady(shared: ReadonlyMap<string, unknown>): boolean {
  let seats = 0;
  for (const [key, who] of shared) {
    if (!key.startsWith("seat:")) continue;
    seats += 1;
    if (shared.get(`ready:${String(who)}`) !== true) return false;
  }
  return seats > 0;
}

/** When, on the world's clock, a rule of the scene's own time is due: the start, or its time after it. Null for the other kinds. */
export const dueAt = (rule: Rule, startedAt: number): number | null => (rule.when === "scene_start" || rule.when === "timer" ? startedAt + Math.max(0, rule.afterMs) : null);
/** The rules of the scene's own time that came due after `from` and no later than `to`, earliest first. */
export function dueBetween(rules: readonly Rule[], startedAt: number, from: number, to: number): { rule: Rule; at: number }[] {
  const out: { rule: Rule; at: number }[] = [];
  for (const rule of rules) {
    const at = dueAt(rule, startedAt);
    if (at !== null && at > from && at <= to) out.push({ rule, at });
  }
  return out.sort((a, b) => a.at - b.at);
}

export type Write = { key: string; value: unknown };
/**
 * What a rule writes to the shared state. `at` is the world's time it happened. `everyone` is true when every page
 * sees it happen: then a flip is from how the scene was written, so that many pages flipping it is one flip.
 */
export function writesOf(rule: Rule, at: number, scene: OwnScene, sceneId: string, shared: ReadonlyMap<string, unknown>, everyone: boolean): Write[] {
  const to = rule.to;
  switch (rule.do) {
    case "move_platform": return to ? [{ key: `move:${to}`, value: { delta: rule.delta ?? [0, 0, 0], ms: rule.ms ?? 3000, loop: rule.loop ?? "pingpong", at } satisfies Move }] : [];
    case "switch_scene": return to ? [{ key: "scene", value: { id: to, at } }] : [];
    case "start_scene": return [{ key: "scene", value: { id: to ?? sceneId, at } }];
    case "set_material": return to ? [{ key: `mat:${to}`, value: rule.material ?? {} }] : [];
    case "set_visible": return to ? [{ key: `vis:${to}`, value: rule.visible ?? true }] : [];
    case "set_text": return to ? [{ key: `text:${to}`, value: rule.text ?? "" }] : [];
    case "toggle_effect": {
      if (!to) return [];
      const writtenOn = scene.effects.find((e) => e.id === to)?.on ?? true;
      const now = shared.get(`fx:${to}`);
      return [{ key: `fx:${to}`, value: rule.on ?? !(everyone || typeof now !== "boolean" ? writtenOn : now) }];
    }
    case "set_screen_state": {
      if (!to || !rule.path) return [];
      const was = shared.get(`screen:${to}`);
      return [{ key: `screen:${to}`, value: written(was !== null && typeof was === "object" && !Array.isArray(was) ? (was as Record<string, unknown>) : {}, rule.path, rule.value ?? null) }];
    }
    default: return [];
  }
}

/** What the page gives the rules to act with. */
export type Hands = {
  now(): number;
  shared(): ReadonlyMap<string, unknown>;
  /** The scene the world says is running, and when it started. */
  running(): { id: string; at: number } | null;
  put(key: string, value: unknown): void;
  /** On this page's person. */
  push(force: Vec): void;
  teleport(at: Vec): void;
};

export function createRules(hands: Hands) {
  let scene: OwnScene | null = null, sceneId = "";
  let started = "", seenTo = 0;
  let inside = new Set<string>();
  let ready = false;
  /** Rules set off with a wait before they act. */
  let waiting: { rule: Rule; at: number; everyone: boolean }[] = [];

  const act = (rule: Rule, at: number, everyone: boolean): void => {
    if (!scene) return;
    if (rule.do === "push") hands.push(rule.force ?? [0, 0, 0]);
    else if (rule.do === "teleport") { if (rule.at) hands.teleport(rule.at); }
    else for (const w of writesOf(rule, at, scene, sceneId, hands.shared(), everyone)) hands.put(w.key, w.value);
  };
  /** Something happened here, to this page's person: the rule acts now, or after its wait. */
  const setOff = (rule: Rule): void => {
    const at = hands.now() + Math.max(0, rule.afterMs);
    if (rule.afterMs > 0) waiting.push({ rule, at, everyone: false });
    else act(rule, at, false);
  };

  return {
    /** A scene to run, or null to stop. What was waiting is forgotten. */
    load(next: OwnScene | null, id: string): void {
      scene = next;
      sceneId = id;
      started = "";
      inside = new Set();
      waiting = [];
      ready = allReady(hands.shared());
    },
    /** Every frame, with where the middle of this page's person is. */
    frame(person: V3): void {
      if (!scene) return;
      const now = hands.now();
      const running = hands.running();
      if (running && running.id === sceneId) {
        const key = `${running.id}@${running.at}`;
        if (key !== started) {
          started = key;
          seenTo = Math.max(running.at - 1, now - LATE_MS);
        }
        for (const due of dueBetween(scene.rules, running.at, seenTo, now)) act(due.rule, due.at, true);
        seenTo = Math.max(seenTo, now);
      }
      const isReady = allReady(hands.shared());
      if (isReady && !ready) for (const rule of scene.rules) if (rule.when === "all_ready") { if (rule.afterMs > 0) waiting.push({ rule, at: now + rule.afterMs, everyone: true }); else act(rule, now, true); }
      ready = isReady;

      const nowInside = new Set<string>();
      for (const zone of scene.zones) if (inZone(zone, person)) nowInside.add(zone.id);
      for (const rule of scene.rules) {
        if (rule.when !== "zone_enter" && rule.when !== "zone_exit") continue;
        const from = rule.when === "zone_enter" ? inside : nowInside, into = rule.when === "zone_enter" ? nowInside : inside;
        // `from` names the zone. With none named, any zone counts.
        const happened = rule.from ? into.has(rule.from) && !from.has(rule.from) : [...into].some((id) => !from.has(id));
        if (happened) setOff(rule);
      }
      inside = nowInside;

      if (waiting.length > 0) {
        const due = waiting.filter((w) => w.at <= now);
        waiting = waiting.filter((w) => w.at > now);
        for (const w of due) act(w.rule, w.at, w.everyone);
      }
    },
    /** A key pressed by this page's person while in a body. */
    key(key: string): void {
      const name = keyName(key);
      for (const rule of scene?.rules ?? []) if (rule.when === "key_press" && rule.key === name) setOff(rule);
    },
    /** Whether everyone in a body is ready, as last seen. */
    ready: (): boolean => ready,
  };
}
