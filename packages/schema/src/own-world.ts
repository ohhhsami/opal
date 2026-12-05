// A world of your own: the contract between the worker that keeps it, the page that draws and builds it, and the
// hatchling tool that writes it (plan/36-own-worlds.md). No imports: the world's page takes this file alone.

/** A block is this many units. A person stands 9 high. */
export const BLOCK = 5;
export const OWN_KINDS = ["room", "field", "board"] as const;
export type OwnKind = (typeof OWN_KINDS)[number];
export const OWN_SIZES = ["small", "medium", "large"] as const;
export type OwnSize = (typeof OWN_SIZES)[number];
/** Width, length, height in units. The floor is at height 0 and the middle of the world is x 0, z 0. */
export const OWN_TEMPLATES: Record<OwnKind, Record<OwnSize, [number, number, number]>> = {
  room: { small: [40, 30, 20], medium: [60, 40, 30], large: [100, 60, 40] },
  field: { small: [120, 120, 30], medium: [200, 200, 40], large: [320, 320, 60] },
  board: { small: [40, 40, 10], medium: [60, 60, 15], large: [100, 100, 20] },
};

export const OWN_LIMITS = {
  blocks: 4096, shapes: 512, screens: 64, texts: 256, spawns: 8, zones: 128, effects: 256, rules: 256, scenes: 16,
  name: 96, about: 240, label: 80, text: 160, html: 60_000, editors: 50,
  /** Bytes of one scene as JSON. */
  scene: 2 * 1024 * 1024,
  /** Keys of the shared state, and bytes of one value. */
  stateKeys: 2000, stateValue: 16 * 1024,
} as const;

export const TEXTURES = ["none", "grass", "wood", "wall", "floor", "stone", "glass", "metal", "fabric"] as const;
export type Texture = (typeof TEXTURES)[number];
export const SHAPES = ["box", "sphere", "capsule", "cylinder", "cone", "plane", "panel"] as const;
export type ShapeKind = (typeof SHAPES)[number];
export const FACINGS = ["fixed", "billboard", "upright"] as const;
export type Facing = (typeof FACINGS)[number];
export const SKIES = ["blank", "day", "sunset", "night"] as const;
export const LIGHTS = ["even", "dim"] as const;
export const VIEWS = ["third", "first", "top"] as const;

/** x, y, z in units. y is up. */
export type Vec = [number, number, number];
export type Material = { color: string; texture: Texture; glow: number };

export type Block = { id: string; at: Vec; size: Vec; material: Material; hidden: boolean };
export type Shape = { id: string; shape: ShapeKind; at: Vec; turn: Vec; size: Vec; material: Material; solid: boolean; carries: boolean; facing: Facing; hidden: boolean };
export type Screen = { id: string; at: Vec; turn: Vec; size: Vec; html: string; state: Record<string, unknown>; facing: Facing };
export type Words = { id: string; value: string; at: Vec; turn: Vec; size: number; color: string; facing: Facing };
/** A body to step into. */
export type Spawn = { id: string; label: string; at: Vec; turn: number; scale: number; color: string; jump: boolean; view: (typeof VIEWS)[number] };
export type Zone = { id: string; label: string; at: Vec; size: Vec };
export type Effect = { id: string; effect: "sparkles" | "trail"; target: string; color: string; on: boolean };

export const RULE_WHENS = ["zone_enter", "zone_exit", "key_press", "timer", "scene_start", "all_ready"] as const;
export type RuleWhen = (typeof RULE_WHENS)[number];
export const RULE_DOS = ["push", "teleport", "move_platform", "switch_scene", "set_material", "set_visible", "toggle_effect", "set_text", "set_screen_state", "start_scene"] as const;
export type RuleDo = (typeof RULE_DOS)[number];
/**
 * When something happens, do something. `from` is what it happens to (a zone); `to` is what is acted on (a shape, a
 * screen, words, an effect, a scene). Which other fields count depends on `do`:
 * push: force. teleport: at. move_platform: delta, ms, loop. switch_scene: to is a scene id. set_material: material.
 * set_visible: visible. toggle_effect: on (left out: flip). set_text: text. set_screen_state: path, value.
 */
export type Rule = {
  id: string; when: RuleWhen; do: RuleDo; from: string | null; to: string | null;
  key: string | null; afterMs: number;
  force?: Vec; at?: Vec; delta?: Vec; ms?: number; loop?: "once" | "pingpong" | "loop";
  material?: Partial<Material>; visible?: boolean; on?: boolean; text?: string; path?: string; value?: unknown;
};

export type OwnScene = {
  settings: { gravity: number; sky: (typeof SKIES)[number]; light: (typeof LIGHTS)[number]; view: (typeof VIEWS)[number]; startOnReady: boolean };
  blocks: Block[]; shapes: Shape[]; screens: Screen[]; texts: Words[]; spawns: Spawn[]; zones: Zone[]; effects: Effect[]; rules: Rule[];
};

/** A world of someone's own, without its scenes. */
export type OwnWorld = {
  id: string; owner: { id: string; name: string }; name: string; about: string;
  kind: OwnKind; size: OwnSize; width: number; length: number; height: number;
  placement?: { x: number; y: number; z: number };
  visibility: "public" | "private"; editors: string[];
  approval?: boolean;
  players?: string[];
  /** The scenes there are, and the one a visit starts in. */
  scenes: { id: string; name: string; version: number }[]; start: string;
  createdAt: string; updatedAt: string;
};
export type OwnRole = "owner" | "edit" | "visit";
/** `stands`: where its dome is in the shared world, while it is public and someone is in it. */
export type WorldEntry = "enter" | "sign-in" | "ask" | "waiting";
export type MemberChange = { name: string; access: "play" | "edit" | "remove" };
export type OwnSeen = { waiting?: string[]; world: OwnWorld; role: OwnRole; me: { id: string; name: string } | null; stands?: { x: number; y: number; z: number } | null };
/** A world someone is in now, as the shared world lists and shows it. */
export type OwnLive = { id: string; name: string; about: string; owner: string; kind: OwnKind; width: number; length: number; height: number; people: number; x: number; y: number; z: number };

/** What a dome shows of the world inside it, at most, and how near a viewer is sent it. */
export const OWN_MINI = { blocks: 120, shapes: 24, screens: 16, dots: 40, near: 150 } as const;
/** A box in the world's own units: its middle, its size, its colour. */
export type MiniBox = { at: Vec; size: Vec; color: string };
/** A world's start scene, small. `key` names the world, the scene and its version: a page that holds it is not sent it again. */
export type OwnMini = {
  key: string;
  /** The blocks nearest the middle. */
  blocks: MiniBox[];
  shapes: (MiniBox & { shape: ShapeKind; id?: string; turn?: Vec })[];
  /** Screens, as bright panels: `turn` is about the upright. */
  screens: { at: Vec; size: Vec; turn: number }[];
};
/**
 * A live world as one viewer of the shared world is sent it. `near`: with the key of its miniature, the miniature
 * itself unless the page holds it, and where the people inside are. `far`: what it is, and nothing more.
 */
export type PlatformMotion = { delta: Vec; ms: number; loop: "once" | "pingpong" | "loop"; at: number };
export type MiniMotion = { key: string; platforms: { id: string; move: PlatformMotion }[] };
export type OwnLiveSeen = OwnLive & { band: "near" | "far"; miniKey: string; mini: OwnMini | null; dots: Vec[]; motion?: MiniMotion; now?: number };
/** Progress shown to the owner inside the builder, carried by the local app. */
export type WorldProgress = {
  run: string; status: import("./events.ts").RunStatus; label: string; since: number; steps: string[]; words: string;
};
/** What was wrong with a scene as it was written. It was kept all the same, unless `refused`. */
export type SceneProblem = { where: string; message: string };

export const OWN_ROUTES = {
  ownPage: "GET /w/:world",                        // the page
  ownList: "GET /worlds",                          // ?q= -> { worlds: OwnLive[] }. Public and with someone in them.
  ownMine: "GET /worlds/mine",                     // signed in -> { worlds: OwnWorld[] }
  ownMake: "POST /worlds",                         // signed in, body { name, about?, kind, size } -> { world }
  ownGet: "GET /worlds/:world",                    // -> OwnSeen
  ownEntry: "GET /worlds/:world/entry",
  ownKnock: "POST /worlds/:world/entry",
  ownCancel: "DELETE /worlds/:world/entry",
  ownPatch: "PATCH /worlds/:world",                // owner, body { name?, about?, visibility?, editors?, start? } -> { world }
  ownRemove: "DELETE /worlds/:world",              // owner
  sceneGet: "GET /worlds/:world/scenes/:scene",    // -> { scene: OwnScene, version }
  scenePut: "PUT /worlds/:world/scenes/:scene",    // owner or editor, body { scene, name?, base? } -> { scene, version, problems }. A new id makes a scene. 409 when base is older than what is kept.
  sceneRemove: "DELETE /worlds/:world/scenes/:scene", // owner or editor. Not the last one.
  ownSocket: "GET /worlds/:world/socket",          // WebSocket: the world's room, and its shared state. ?x=&y=&z= where in the shared world the visitor came from.
} as const;

/**
 * The shared state everyone in a world agrees on: a small map. Keys:
 * `scene` -> { id, at } the scene running and when it started (ms, the world's clock).
 * `seat:<spawn id>` -> a person's id. Only an empty seat is taken; it empties when they leave.
 * `ready:<person id>` -> true.
 * `mat:<id>`, `vis:<id>`, `fx:<id>`, `text:<id>`, `screen:<id>` (an object merged over the screen's state),
 * `move:<id>` -> { delta, ms, loop, at } a platform set moving at a time.
 */
export type OwnSend =
  | { type: "own:put"; key: string; value: unknown }
  | { type: "own:drop"; key: string }
  /** Whoever may build clears everything a visit changed: the scene as it was written. */
  | { type: "own:reset" };
export type OwnTell =
  /** On entering: the whole state, and the world's clock now (ms). */
  | { type: "own:state"; state: Record<string, unknown>; now: number; role: OwnRole }
  | { type: "own:set"; key: string; value: unknown; by: string }
  | { type: "own:gone"; key: string }
  /** A scene, or the world itself, was written: read it again. */
  | { type: "own:changed"; scene: string | null; version: number };
