import { BUILT_IN_ANIMALS, type CreatureRef } from "@egg/schema/creature";

export type ShellPath = "canvas" | "css3d" | "flat";

export type Stage = "egg" | "hatched" | "fledgling" | "flying" | "soaring";

export const SPECIES = ["chick", "puppy", "kitten", "duckling", "bunny", "penguin", "fox", "owl", "hamster", "bluebird"] as const;
export type Species = (typeof SPECIES)[number];

/**
 * One of the ten for a seed, the same every time. A hatchling that never chose a body is not one of these any
 * more: it is a figure, by `figureFor` (`scene/objects/pets/packs.ts`).
 */
export function speciesFor(seed: string): Species {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return BUILT_IN_ANIMALS[(h >>> 0) % BUILT_IN_ANIMALS.length]!;
}

export type RoomObject = {
  id: string;
  kind: "egg" | "module" | "hatchling";
  icon?: string;
  /** A module tile's colour, as CSS hex. Left out, it takes the accent. */
  color?: string;
  label: string;
  stage?: Stage;
  /**
   * What creature a hatchling is: one of the ten, a Monster, or `own:<id>` for one the page has been given
   * (plan/37-creatures.md). Left out, or naming nothing the page has, it is the figure its seed gives.
   */
  species?: Species | CreatureRef;
  /** Something that never changes for this hatchling, so it is always the same creature. */
  seed?: string;
  dot?: boolean;
  /** A hatchling with work to do. It walks to the board and stays at it. */
  busy?: boolean;
  /** A hatchling with nothing ahead of it. It sleeps in the nest. */
  resting?: boolean;
  /** Its computer in the cloud is at work: it sits at a TV of its own and plays, and the TV shows that screen. */
  computer?: boolean;
  /** It is writing to someone through a chat channel, or being written to: it stands in a phone booth. */
  call?: RoomCall;
  /**
   * Opal. It has no body: it is in the room only while it talks with helpers, and then as a small orb of light
   * over its place at their table.
   */
  orb?: boolean;
  /** It has come to the front to talk to the owner (the app draws it there), so it is not in the room meanwhile. */
  front?: boolean;
};

/**
 * A phone booth's sign and bubble: the channel's icon and colour, who is at the other end (their picture, or the
 * first letters of their name), and the latest line, `in` when they wrote it. A new `at` shows the bubble again.
 */
export type RoomCall = { icon: string; tint: string; name: string; picture: string | null; dir: "in" | "out"; text: string; at: string };

/**
 * The live pictures for the TVs, from the app. `watch` says which hatchlings have a TV now, in order (room object
 * ids), so the app can open screens for the first few; `canvas` is the picture for one, or null for none yet.
 */
export type TvScreens = { watch(objects: string[]): void; canvas(object: string): HTMLCanvasElement | null };

/** Hatchlings who talked to each other lately. A table is set out for them, and they gather round it. */
export type RoomMeeting = { id: string; who: string[] };

/** One line on the room's whiteboard: something a hatchling is doing or will do. */
export type BoardRow = {
  id: string;
  /** The room object that does it. */
  who: string;
  text: string;
  /** When, already in words: "09:00", "Thu 07:00". */
  when?: string;
  /** It is being done now. */
  now?: boolean;
};

export type Level = "room" | "module" | "page" | "record";

/**
 * `beside` sits square to the camera at the right of the focus panel, which moves over to make room.
 * `far-left` and `far-right` are past the side panels and unseen: where a side panel leaves to and comes in from.
 */
export type Slot = "focus" | "left" | "right" | "far-left" | "far-right" | "peek" | "stage" | "beside" | "hidden";

export type TravelTarget = { level: Level; key: string };

export type Moment = { firstBus?: boolean; kind: "arrival" | "growth" | "first-launch"; object: string; key: string };

export const LEVELS: Level[] = ["room", "module", "page", "record"];

export const STAGES: Stage[] = ["egg", "hatched", "fledgling", "flying", "soaring"];
