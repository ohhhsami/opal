// What one hatchling is in the room's life: what it wants, how it stands, what it is in the middle of.
/** `game`: its computer in the cloud is at work, so it sits at its TV and plays. `call`: it is writing through a chat channel, in a phone booth. */
export type Want = "play" | "sleep" | "work" | "game" | "call";
export type Resident = { id: string; want: Want; flies?: boolean; egg?: boolean };
/** Where one hatchling is and how it holds itself. `y` is its height off the floor from jumps, beds and the step at the board. */
/** `aloft` is up in the air, clear of those on the floor, and `alt` is how high it means to fly. */
/** `walked` is how far it has gone on the floor in all: its legs keep time with it. */
/** `working` is at its work. `seated` is at a table with others, and `talking` is its turn to speak there. `gaming` is sat at its TV. `calling` is stood in a phone booth, the receiver at its ear. */
export type Pose = { x: number; z: number; y: number; heading: number; pace: number; walked: number; aloft: boolean; alt: number; asleep: number; working: boolean; seated: boolean; talking: boolean; gaming: boolean; calling: boolean };
/** Hatchlings who talked to each other lately: the talk, and who was in it. */
export type Meeting = { id: string; who: string[] };

/** `led`: with nothing it has to do, on the bus or on its way in from it (engine/living.ts). The life leaves it be: no game takes it, and nothing keeps it in the pen. */
export type Mode = "wander" | "chase" | "flee" | "catch" | "kick" | "bounce" | "lead" | "follow" | "nap" | "work" | "meet" | "game" | "call" | "led";
/** The games the pen takes up in turn. */
export const GAMES = ["catch", "tag", "football", "train"] as const;
export type GameName = (typeof GAMES)[number];
export type Body = Pose & Required<Resident> & {
  mode: Mode;
  tx: number;
  tz: number;
  speed: number;
  /** When this activity ends. */
  until: number;
  /** When it next decides something. */
  next: number;
  since: number;
  other: string | null;
  there: boolean;
  /** A heading to hold while standing, or null to keep the one it has. */
  face: number | null;
  tired: number;
  naps: number;
  /** How fast it is going on the wing: it gathers speed and sheds it, where a walker just goes. */
  vel: number;
  /** Where it likes to fly next to another: a little above or a little below, never level. */
  tier: number;
  /** It is flying on through the place it is heading for, not stopping there. */
  through: boolean;
  /** A circle it is flying: stretches left, its centre, how wide, which way round, and how far round it is. */
  loop: number;
  cx: number;
  cz: number;
  wide: number;
  dir: number;
  turn: number;
  jumpAt: number;
  jumpH: number;
  rest: number;
  /** Which bean bag is its own while it sleeps (past the last of them, a place on the floor), or -1. */
  bag: number;
  /** Getting up: awake, and walking clear of the bean bags before it does anything else. */
  up: boolean;
  /** On its way to a seat: which way round a table it goes (1 or -1), and where and when it last got anywhere. */
  flip: number;
  stuckAt: number;
  /** Until when it steps back out of a corner it got wedged in. */
  away: number;
  sx: number;
  sz: number;
};
export type Game = { players: string[]; holder: number; to: number; state: "gather" | "hold" | "fly"; t0: number; dur: number; from: [number, number, number]; apex: number; until: number; leapt: boolean; home: { x: number; z: number } };

export const RUN = 1.25;
export const WALK = 0.55;
export const NEAR = 0.07;


export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const turn = (from: number, to: number, by: number): number => {
  const d = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return from + Math.sign(d) * Math.min(Math.abs(d), by);
};
