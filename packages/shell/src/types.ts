export type ShellPath = "canvas" | "css3d" | "flat";

export type Stage = "egg" | "hatched" | "fledgling" | "flying" | "soaring";

export const SPECIES = ["chick", "puppy", "kitten", "duckling", "bunny", "penguin", "fox", "owl", "hamster", "bluebird"] as const;
export type Species = (typeof SPECIES)[number];

/** The creature a hatchling is, the same every time for the same seed. */
export function speciesFor(seed: string): Species {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return SPECIES[(h >>> 0) % SPECIES.length]!;
}

export type RoomObject = {
  id: string;
  kind: "egg" | "module" | "hatchling";
  icon?: string;
  /** A module tile's colour, as CSS hex. Left out, it takes the accent. */
  color?: string;
  label: string;
  stage?: Stage;
  /** What kind of creature a hatchling is. Left out, it follows from the id. */
  species?: Species;
  /** Something that never changes for this hatchling, so it is always the same creature. */
  seed?: string;
  dot?: boolean;
  busy?: boolean;
};

export type Level = "room" | "module" | "page" | "record";

/** `beside` sits square to the camera at the right of the focus panel, which moves over to make room. */
export type Slot = "focus" | "left" | "right" | "peek" | "stage" | "beside" | "hidden";

export type TravelTarget = { level: Level; key: string };

export type Moment = { kind: "arrival" | "growth" | "first-launch"; object: string; key: string };

export const LEVELS: Level[] = ["room", "module", "page", "record"];

export const STAGES: Stage[] = ["egg", "hatched", "fledgling", "flying", "soaring"];
