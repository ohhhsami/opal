// What every part of the world's page shares: the scene, the person, the clock, a way to hear of things, and the
// few things each part offers the others. A part is one file with an `init(ctx)`; main.ts calls them in order.
import type * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { Person, Share, WorldHit, WorldMeta, WorldPillar, WorldSend, WorldTag, WorldTell, WorldThing } from "@egg/schema/world";
import type { IconName } from "./icon-paths.ts";
import type { displayLights } from "./display-light.ts";
import type { StudioLook } from "./studio.ts";

/**
 * `talk`, `chat` and `share` are the dock's, at the bottom; the rest are the panel's, at the top left. `world` is a
 * tab only in a world someone builds; `search` only in the world everyone shares.
 */
export type Tab = "talk" | "chat" | "share" | "near" | "live" | "search" | "world" | "worlds" | "games";
export type Billboard = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

/** Something in the scene that can be clicked. `shown` false means it is passed through. Higher `priority` wins over nearer. */
export type Pickable = { mesh: THREE.Object3D; priority?: number; shown?: () => boolean; pick: () => void };

/** Where the person is and how they look at the world. Owned by player.ts; everyone may read it. */
export type Me = {
  /** The point the person is at: their feet. The view circles a point `VIEW.lookHeight` above it. */
  pos: THREE.Vector3;
  crown: THREE.Vector3;
  yaw: number; pitch: number; radius: number;
  /** Any movement key held, or being carried somewhere. */
  moving: boolean;
  /** Rooted by a share: movement keys do nothing. Set by shares.ts. */
  rooted: boolean;
  /** How far the view has gone from behind the person to their own eyes: 0 to 1. The figure hides past 0.55. */
  firstPerson: number;
  /**
   * Set in a world of your own while the person is on foot or in a body: it moves `pos` itself each frame (gravity,
   * floors, walls), and player.ts then leaves `pos` alone. The view and the figure still follow. Null: free flight.
   */
  driver: ((dt: number, t: number) => void) | null;
  /** The creature this person is: a creature's reference (plan/37-creatures.md), or empty. Set by the panel's picker; the figure and what is told to others follow the `look` event. */
  look: string;
  /** Where free flight may go. The shared world: any x and z, 12 to 360 high. A world of your own: inside its box. */
  limits: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
};

/** A figure: a person, real or not, as one of Egg's creatures on the wing. Built by figure.ts. */
export type Figure = {
  group: THREE.Group;
  crown(out: THREE.Vector3): THREE.Vector3;
  /** How much of the figure is there: it grows in from nothing and folds away to nothing. 0 hides it. */
  fade(opacity: number): void;
  /** How much of it shows through: 1, less while it stands before what is being read. Its name and bubble follow it. */
  seen(): number;
  /** Moves the figure to `to` this frame and poses it by how it got there: facing, lean, limbs, hoop. Call every frame. */
  step(to: THREE.Vector3, dt: number, t: number, opts?: { maxSpeed?: number; face?: number | null; bob?: number; land?: boolean }): void;
  dispose(): void;
};

/** A bubble over a head. Built by bubbles.ts. */
export type Bubble = {
  /** Words, one icon (a reaction, or what a pretend person shows), or the three dots of someone too far to read. */
  show(what: { text?: string; icon?: IconName; dots?: boolean; thought?: boolean; label?: string }, seconds: number, opts?: { bounce?: boolean }): void;
  hide(): void;
  /** For a person, start at the lower edge and return the occupied height in the camera plane. */
  step(at: THREE.Vector3, dt: number, t: number, opacity?: number, scale?: number): number;
  dispose(): void;
};

/**
 * Someone about in the world who is not a person: a hatchling on the wing or in a yard (plan/51-personality.md).
 * Whoever draws it offers it to sims.ts, so it can be clicked, spoken to and followed.
 */
export type Sim = {
  id: string;
  /** Which creature it is: a reference of Egg's list. */
  ref: string;
  /** What a click lands on. */
  mesh: THREE.Object3D;
  shown(): boolean;
  /** Where its body is. Null when it is not about. */
  at(out: THREE.Vector3): THREE.Vector3 | null;
  /** The top of its head, where a bubble starts. */
  head(out: THREE.Vector3): THREE.Vector3;
  /** Spoken to: it and whoever it was with stop, and it faces this point. With null they go on. */
  hold(to: THREE.Vector3 | null): void;
};

/** Someone a chat is with: a person near, or one simulated. `key` is the person's id, or `sim:` and its id. */
export type Partner = { key: string; name: string; look: string; seed: string; sim: Sim | null };

/**
 * Something that can stand between the view and what is being read (sight.ts). `box` is where it stands, for good;
 * `ball` is a point that moves, and how far it reaches round it. `root` is thinned by sight itself. `fade` is told
 * how much of it shows, 0 to 1, for what its owner thins by hand: a label, a material of its own.
 */
export type Standing = { root?: THREE.Object3D; box?: THREE.Box3; ball?: { at: THREE.Vector3; radius: number }; fade?(shown: number): void };

/** A view to fly to. Any part left out stays as it is. */
export type View = { x: number; y: number; z: number; yaw?: number; pitch?: number; radius?: number };

export type Events = {
  /** What the world is, read at the start and every ten seconds. */
  meta: WorldMeta;
  /** The cells round the person were loaded and the scene was built from them. */
  land: { pillars: WorldPillar[]; tags: WorldTag[]; things: WorldThing[] };
  /** A topic was opened, or with null closed. */
  tag: { id: string | null };
  /** A thing is being read, or with null no longer. */
  read: { thing: WorldThing | null };
  /** A search result was chosen that stands nowhere yet, or is on its way. */
  hit: { hit: WorldHit };
  /** Every message from the world, as it comes. */
  tell: WorldTell;
  /** The line to the world came up or went down. */
  net: { connected: boolean };
  /** The person chose another creature to be. */
  look: { look: string };
  /** A guest chose the name they are seen under. */
  named: { name: string };
  /** Someone else was clicked, or with null let go of. */
  person: { id: string | null };
  /** Someone simulated is being spoken to, or with null no longer. */
  sim: { sim: Sim | null };
  /** A line of the talk with one simulated: the person's words, or its answer. An answer with neither words nor a face is none. */
  simLine: { sim: Sim; from: "you" | "it"; text?: string; icon?: IconName };
  /** A tab was chosen, in the panel or in the dock. */
  tab: { tab: Tab };
  /** A key that no part took: Escape closes things in order. Return true from a handler through `ctx.escape`. */
  resize: { width: number; height: number };
};

export type Services = {
  /** figure.ts */
  /**
   * `look` is the creature's reference; left out, the one of the ten the seed gives. A made one not yet held is the
   * stand-in `standIn` gives until it comes. `stage` is how grown: 3 and 4 fly. `outline` is kept for callers and not drawn.
   */
  figures: { make(seed: string, opts?: { scale?: number; outline?: string; far?: boolean; look?: string; stage?: number; standIn?: string; atOnce?: boolean }): Figure };
  /** sight.ts: what stands before the card being read thins away. The return takes it back: call it before dropping `root`. */
  sight: { add(it: Standing): () => void };
  /** bubbles.ts */
  bubbles: { make(accent: string): Bubble };
  /** land.ts: the standing world. */
  land: {
    tags(): WorldTag[];
    pillars(): WorldPillar[];
    /** Where a topic is drawn. Its height is the page's own: the busiest topic of a pillar hangs highest. */
    tagAt(id: string): THREE.Vector3 | null;
    openTag(): string | null;
    /** Opens a topic, fanning its things out, or with null closes the open one. */
    open(id: string | null): void;
    /** The drawn card of a thing in the open topic: its middle, size and which way it faces. Null when it is not out. */
    card(thing: string): { at: THREE.Vector3; width: number; height: number; normal: THREE.Vector3; thing: WorldThing } | null;
    /** Makes sure the cells round a point are loaded and built. Resolves when they are. */
    load(x: number, z: number): Promise<void>;
    /** Shows a thing that is not among the ten drawn round its topic, so a search can reach it. */
    reveal(thing: WorldThing): void;
  };
  /** travel.ts: carrying the person and the view. */
  fly: {
    /** A straight, eased move of the person and the view. Resolves on arrival, or early when something else takes over. */
    to(view: View, ms: number): Promise<boolean>;
    /** Draws the way, carries the person along an arc and stops short of the place. */
    travel(to: { x: number; y: number; z: number }, colour: string): Promise<boolean>;
    /** Opens a thing's topic if it is not, and pushes in to read its card. */
    read(thing: WorldThing): Promise<void>;
    /** Stops reading and anything in flight, and gives the view back. */
    letGo(): void;
    busy(): boolean;
  };
  /** net.ts: the line to the world. */
  net: {
    send(message: WorldSend): boolean;
    connected(): boolean;
    room(): number | undefined;
    focus(kind: "chat" | "follow", id?: string): void;
    /** Who this page is to the world. Empty until it is ready. */
    id(): string;
    account(): { id: string; name: string } | null;
    /** What the world calls this person: the account's name, or a guest's own. Empty until it is ready. */
    name(): string;
    guest(): boolean;
    /** The people sent to this visitor and where each figure is drawn now. */
    people(): Map<string, Person>;
    drawnAt(id: string): THREE.Vector3 | null;
  };
  /** panel.ts: the glass panel at the top left, and the dock at the bottom. A tab is found in whichever has it. */
  panel: {
    show(tab: Tab): void;
    /** The panel's own tab. */
    tab(): Tab;
    /** The element a tab's own part fills. */
    slot(tab: Tab): HTMLElement;
    /** A dot on a tab: something in it has not been looked at. */
    mark(tab: Tab, on: boolean): void;
    /** Asks the person to sign in: the network's page on the web, Egg itself inside Egg. */
    signIn(): void;
  };
  /** sims.ts: those about who are not people. */
  sims: {
    /** Offers one. The return takes it back. */
    add(sim: Sim): () => void;
    all(): Sim[];
    /** The one being spoken to. */
    talking(): Sim | null;
    talk(sim: Sim | null): void;
    /** Says words to the one being spoken to. False when there is none. */
    say(text: string): boolean;
    /** Drops what was said with one, kept for the visit. */
    forget(id: string): void;
  };
  /** chat.ts: the threads in the dock's Chat tab. */
  chat: {
    /** Opens the thread with someone, and shows it. */
    open(one: Partner): void;
    /** A line came in that has not been looked at. */
    unread(key: string): boolean;
    /** Puts the keys in the open thread's field. False when Chat is not showing one. */
    focus(): boolean;
  };
  /** The lower edge of this person's share row, above their name and current speech. */
  shareBase(id: string): THREE.Vector3 | null;
  /** shares.ts */
  shares: { all(): Share[]; mine(): Share[]; watching(id: string): boolean };
};

export type Ctx = {
  displays: ReturnType<typeof displayLights>;
  canvas: HTMLCanvasElement;
  ui: HTMLElement;
  /** Egg's renderer, on its WebGL 2 backend. */
  renderer: WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Everything of the world hangs under one of these, in this drawing order. */
  layers: Record<"decor" | "pillars" | "lines" | "tags" | "things" | "people" | "anchors" | "screens" | "visitors" | "player" | "trails" | "routes" | "effects", THREE.Group>;
  me: Me;
  meta: WorldMeta | null;
  /** Seconds since the page started, and the last frame's length (at most 0.05). */
  t: number; dt: number;
  /** The id of a world of someone's own when the page is showing one (plan/36-own-worlds.md). Null: the world everyone shares. */
  own: string | null;
  /** Opened inside Egg: opening a thing, signing in and asking a hatchling go to Egg by message. */
  inEgg: boolean;
  /** The visiting session Egg handed over, if any. */
  token: string | null;
  narrow: boolean;
  /** Runs every frame, in the order added, before the scene is drawn. */
  frame(fn: (dt: number, t: number) => void): void;
  on<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void): void;
  emit<K extends keyof Events>(event: K, payload: Events[K]): void;
  /** Escape closes one thing at a time. A handler returns true when it closed something; later ones are then not asked. Last added is asked first. */
  onEscape(fn: () => boolean): void;
  pickables: Set<Pickable>;
  /** A flat picture that always faces the view. Registered so it is turned every frame; `drop` unregisters and frees it. */
  billboard(texture: THREE.Texture, width: number, height: number, opts?: { opacity?: number; fog?: boolean; depthTest?: boolean; order?: number }): Billboard;
  /** Anything else that should always face the view: it is turned every frame like a flat picture. `drop` lets go of it. */
  facing<T extends THREE.Object3D>(object: T): T;
  drop(object: THREE.Object3D): void;
  /** Writes the shaders an object will need, without drawing it and without stopping the page, and keeps it so they stay written. Give it something small that is not in the scene. */
  warm(object: THREE.Object3D): Promise<void>;
  /** One line at the bottom of the window, replacing whatever was there. */
  toast(text: string, ms?: number): void;
  /** How see-through a thing this far from the view is: 1 near, 0 at the end of the fog. */
  fadeAt(distance: number, near?: number): number;
  /** Changes the studio the scene stands in: its far colour, its light, whether the light field shows. For a place with a sky of its own. */
  tint(look: StudioLook): void;
  use: Services;
};
