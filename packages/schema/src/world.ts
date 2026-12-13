// The world: the contract between the worker that keeps it and the page that draws it (plan/35-world.md).
// No imports but the creature's document, which brings no zod: the world's page takes these files alone.
import { isCreatureRef } from "./creature.ts";
import type { CreatureDoc } from "./creature.ts";

/** Numbers both sides agree on. Distances are world units: a person is about 12 tall. */
export const WORLD = {
  /** The world is cut into square cells this wide. A visitor is sent only the cells near them. */
  cell: 64,
  /** Floors of things up a pillar. */
  levels: 4,
  /** Things drawn round one topic. The rest are found by searching. */
  shownPerTopic: 10,
  /** Cells sent each way round the person: wide screens, narrow ones. */
  range: 6, rangeNarrow: 5,
  /** Pillars and topics are sent from further off than things, so the skyline is there before the cards. */
  pillarPad: 37, tagPad: 5,
  /** Fog, and the distances things fade by. */
  fogNear: 96, fogFar: 850,
  /** Minutes a thing counts as new: someone carries it in. */
  newMinutes: 10,
  /** Results a search returns. */
  hits: 12,
} as const;

/** Talking and sharing, all by distance. */
export const WORLD_TALK = {
  sayMax: 160, saySeconds: 8, sayRadius: 180,
  shareRadius: 96, most: 20,
  nameMax: 40, titleMax: 96,
  /** A person is sent this often while moving, and at rest. Milliseconds. */
  movingMs: 200, restingMs: 1000,
  /** Anything at all, words, and all of it in a minute. */
  anyMs: 200, wordsMs: 500, perMinute: 40,
  /** A yes to joining lasts this long, once. */
  yesSeconds: 60,
  /** People further than this hear of someone's moves less often. */
  nearRadius: 640, farMs: 2000,
  /** Whoever is this near, about three bodies, can be followed (plan/51-personality.md). */
  followRadius: 36,
  /** Someone simulated who was spoken to goes back to what it was doing after this long with no words, or when the person is this far. */
  simIdleSeconds: 45, simRadius: 120,
} as const;

/** What a visitor sees of the live room in Everyone. */
export const WORLD_PRESENCE = { avatars: 20, radius: 640, refreshMs: 500 } as const;

/** The twelve reactions. Sent as `:name:` through the same message as words; drawn as one large icon. */
export const REACTIONS = ["heart", "like", "laugh", "wow", "sad", "angry", "fire", "party", "clap", "love", "eyes", "cheer"] as const;
export type Reaction = (typeof REACTIONS)[number];
export const reactionOf = (text: string): Reaction | null => {
  const name = /^:([a-z]+):$/.exec(text.trim())?.[1] as Reaction | undefined;
  return name && (REACTIONS as readonly string[]).includes(name) ? name : null;
};
/** What a guest may send: the glad ones, and nothing else. A guest has no words. */
export const GUEST_REACTIONS: readonly Reaction[] = ["heart", "like", "laugh", "wow", "fire", "party", "clap", "love", "cheer"];

/** A guest's name when they give none: two words from these, picked by chance. */
const GUEST_FIRST = ["Bright", "Calm", "Kind", "Lucky", "Merry", "Quiet", "Sunny", "Swift", "Tiny", "Brave", "Gentle", "Jolly", "Mellow", "Bouncy", "Cosy", "Sleepy"];
const GUEST_SECOND = ["Otter", "Finch", "Panda", "Fox", "Wren", "Koala", "Robin", "Lynx", "Moth", "Seal", "Hare", "Newt", "Puffin", "Badger", "Heron", "Bunny"];
export function guestName(random: () => number = Math.random): string {
  const pick = (from: readonly string[]): string => from[Math.floor(random() * from.length) % from.length]!;
  return `${pick(GUEST_FIRST)} ${pick(GUEST_SECOND)}`;
}

export type WorldBounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/** A tower that a group of topics stands round. */
export type WorldPillar = { id: string; title: string; x: number; y: number; z: number; radius: number; height: number; levels: number; tagCount: number; importance: number; cx: number; cz: number };

/** A topic, in orbit round its pillar. */
export type WorldTag = { id: string; label: string; pillar: string; x: number; y: number; z: number; angle: number; orbit: number; depth: number; things: number; shown: number; cx: number; cz: number };

/** A published thing, standing by one of its topics. One thing stands once for each topic it has. */
export type WorldThing = {
  id: string; tag: string; pillar: string;
  /** This is the thing's first topic: where a search takes you. */
  main: boolean;
  x: number; y: number; z: number; level: number; rank: number; score: number; size: number;
  tier: "hero" | "standard" | "hint" | "hidden";
  /** Which way it faces: towards its pillar. */
  heading: number;
  cx: number; cz: number;
  title: string; about: string; owner: string; kind: "site" | "document" | "post"; together: boolean; thumb: string; updatedAt: string; opens: number;
};

export const WORLD_ROUTES = {
  worldPage: "GET /world",                 // the page
  worldMeta: "GET /world/meta",            // -> WorldMeta
  worldStream: "GET /world/stream",        // ?x0=&x1=&z0=&z1= cells -> WorldStream
  worldSearch: "GET /world/search",        // ?q= -> { hits: WorldHit[] }
  worldLives: "GET /world/lives",          // ?x0=&x1=&z0=&z1= cells, ?x=&y=&z= the viewer, ?have= miniature keys held -> { worlds: OwnLiveSeen[] }. Worlds of someone's own with people in them, standing near.
  worldSocket: "GET /world/socket",        // WebSocket. ?t= a visiting token, else the cookie. Without either: a guest, named by ?n=.
} as const;

export type WorldMeta = { world: string; builtAt: string; bounds: WorldBounds; pillars: number; tags: number; things: number; people: number; me: { id: string; name: string } | null };
export type CellRange = { x0: number; x1: number; z0: number; z1: number };
export type WorldStream = { builtAt: string; cells: CellRange; pillars: WorldPillar[]; tags: WorldTag[]; things: WorldThing[] };
/** A search result. `place` is where it stands, when it stands anywhere yet. */
export type WorldHit = { id: string; title: string; about: string; owner: string; kind: "site" | "document" | "post"; together: boolean; thumb: string; topics: string[]; updatedAt: string; place: WorldThing | null };

/** Someone in the world, as others are told of them. */
/** `look` is the creature they chose to be, as a reference (plan/37-creatures.md), or empty for the one their name gives them. */
/** `guest`: not signed in. Seen, named by themself, hears; sends only the glad reactions. */
export type Person = { id: string; name: string; x: number; y: number; z: number; heading: number; moving: boolean; look: string; guest?: true };
/** A look as it may be passed on: a creature's reference (a pack creature's name, or `own:<id>`), else none. */
export const creatureOf = (value: unknown): string => (isCreatureRef(value) ? value : "");

/**
 * A person's own figures, kept on the network with their account (plan/37-creatures.md). A figure's id is 16 of
 * a-z2-7 and unique on the whole network, so `own:<id>` names it anywhere. Reading one is open; the rest are the owner's.
 */
export const FIGURE_ROUTES = {
  mine: "GET /figures/mine",     // -> FiguresMine. Any session of the account, a visiting one too.
  look: "PUT /figures/look",     // { look } -> { look }. The reference the account wears.
  add: "POST /figures",          // { doc } -> FigureKept. A new id, unless doc.id is already one of the caller's.
  get: "GET /figures/:id",       // -> { doc }. Anyone.
  put: "PUT /figures/:id",       // { doc } -> FigureKept. The owner's.
  remove: "DELETE /figures/:id", // -> { ok }. The owner's.
} as const;
export const isFigureId = (v: unknown): v is string => typeof v === "string" && /^[a-z2-7]{16}$/.test(v);
export type FiguresMine = { figures: CreatureDoc[]; look: string };
/** The document as kept, and what the clamp changed in it. */
export type FigureKept = { doc: CreatureDoc; fixed: string[] };

export const SHARE_KINDS = ["screen", "camera", "audio", "voice", "game"] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];
/** One of these each at a time: a screen, a camera or voice share, a walking voice, a game. Camera and walking voice end each other. */
export const slotOf = (kind: ShareKind): "screen" | "av" | "voice" | "game" => (kind === "camera" || kind === "audio" ? "av" : kind);

/** Something a person carries above their head. */
export type Share = {
  id: string; host: string; hostName: string; kind: ShareKind; title: string;
  /** Width over height of the picture. */
  aspect: number; video: boolean; audio: boolean;
  /** `origin` is rooted and listed. `member` is inside someone's circle. `voice` walks. */
  role: "origin" | "member" | "voice";
  /** The origin this is part of, for a member. */
  anchor: string | null; anchorHost: string | null;
  /** How many get the picture and sound, and how many may. */
  viewers: number; max: number;
  /** A game: the published thing. */
  thing: { id: string; title: string; thumb: string } | null;
  /** A game: how many are at its table now. Each share of a game is a table of its own: the thing's room named by the share's id. */
  seated?: number;
  /** Arrival point for a rooted share, independent of its host's avatar. */
  position?: { x: number; y: number; z: number };
  at: number;
};
export type ShareBrief = Pick<Share, "id" | "host" | "hostName" | "kind" | "title" | "viewers" | "max">;

/** What the page sends. */
export type WorldSend =
  | { type: "here"; x: number; y: number; z: number; heading: number; moving: boolean; look?: string; chat?: string; follow?: string }
  /** `to`: one person near, and only they read it (a chat). Left out: everyone near. */
  | { type: "say"; text: string; to?: string }
  /** A guest names themself. Ignored from anyone signed in: their name is their account's. */
  | { type: "name"; name: string }
  | { type: "opened"; thing: string }
  | { type: "share:start"; kind: Exclude<ShareKind, "voice">; title?: string; aspect?: number; video: boolean; audio: boolean; thing?: string; anchor?: string }
  | { type: "share:title"; id: string; title: string }
  | { type: "share:stop"; id?: string }
  | { type: "voice:start" }
  | { type: "voice:stop" }
  | { type: "join:ask"; anchor?: string; kind: ShareKind }
  | { type: "join:cancel"; anchor: string }
  | { type: "join:decide"; anchor: string; who: string; yes: boolean }
  | { type: "join:kick"; share: string }
  /** WebRTC, for one share, to one person. The world only passes it on, and only between a share's host and its audience. */
  | { type: "rtc"; to: string; share: string; data: unknown };

/** What the world sends. */
export type WorldTell =
  /** `name`: what the world calls this person, a guest's own name included. */
  | { type: "ready"; me: { id: string; name: string } | null; id: string; guest: boolean; name: string; room?: number }
  | { type: "room:count"; people: number }
  | { type: "people"; people: Person[] }
  | { type: "person"; person: Person }
  | { type: "gone"; id: string }
  /** `full` false: too far to read. The text is then empty. `until` is a time in ms. `to`: said to that one person only, and told to the two of them. */
  | { type: "said"; who: string; text: string; full: boolean; until: number; to?: string }
  | { type: "refused"; what: "say" | "share" | "voice" | "join"; message: string }
  /** A guest's name that is an account's: they keep the one they had. */
  | { type: "refused"; what: "name"; message: string; name: string }
  | { type: "shares"; shares: Share[] }
  | { type: "share"; share: Share }
  | { type: "share:end"; id: string; host: string }
  /** You are in, or out of, a share's audience. */
  | { type: "watch"; id: string; on: boolean }
  | { type: "share:position"; id: string; position: NonNullable<Share["position"]> }
  /** To a share's host: who joined and left its audience. Media goes to them. */
  | { type: "audience"; id: string; add: string[]; remove: string[] }
  | { type: "join:needed"; anchor: ShareBrief; kind: ShareKind; message: string }
  | { type: "join:asked"; anchor: string; who: string; name: string; kind: ShareKind }
  | { type: "join:waiting"; anchor: ShareBrief }
  | { type: "join:cancelled"; anchor: string; who: string; message?: string }
  | { type: "join:answer"; anchor: ShareBrief | null; yes: boolean; kind: ShareKind; message: string }
  | { type: "kicked"; anchor: string; message: string }
  | { type: "rtc"; from: string; share: string; data: unknown }
  /** Things were laid out again: ask for the cells afresh. */
  | { type: "moved"; builtAt: string };

/** Loudness of a share by distance on the ground: full close by, falling steeply, nothing past the circle. */
export function loudness(distance: number, radius: number = WORLD_TALK.shareRadius): number {
  const far = Math.max(16, radius);
  const full = Math.min(8, Math.max(5, far * 0.08));
  if (distance <= full) return 1;
  if (distance >= far) return 0;
  const gain = (1 - (distance - full) / (far - full)) ** 3.5;
  return gain < 0.02 ? 0 : gain;
}

/** A name or a title as it may be shown: no control characters, one space between words, cut to length. */
export function tidy(text: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return String(text ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** A game conversation saved in the local workspace, as shown inside Opal's world. */
export type GameBuild = {
  id: string;
  title: string;
  status: string;
  activity: string;
  previous?: string[];
  elapsed?: string;
  site: string | null;
  lines?: { id: string; who: "you" | "hatchling"; text: string; at: string }[];
};
