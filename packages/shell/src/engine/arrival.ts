// A new hatchling's arrival as plain numbers, tested without a GPU: a bus drives in along the very back of the
// room and stops, its door opens, the newcomers step off one after another, the door shuts and it drives away.
// However many come together, it is one bus. Times are seconds from the start of its visit.

/**
 * The bus, in its own frame: its middle on the floor, its nose along +x, its door on the side toward you (+z).
 * `floor` is what its riders stand on and `sill` the foot of its windows. `aisle` is where those getting off wait,
 * `seats` where the others sit, `queue` how far apart they wait, and `kerb` how far out from its side one lands.
 */
export const BUS = {
  length: 3, depth: 0.92, height: 1.32, clear: 0.14, floor: 0.4, sill: 0.58,
  wheel: 0.165, axles: [-0.95, 0.42],
  door: { x: 1.06, w: 0.5 },
  /** Its windows, rear to front: the middle of each, and how wide. A rider sits at each; the last seat is the driver's. */
  windows: [-1.07, -0.525, 0.02, 0.565], window: 0.5,
  aisle: 0.16, seats: -0.17, driver: 1.2, queue: 0.44, kerb: 0.36,
} as const;

/** How long each part takes: driving in, the door opening, one stepping off, the wait before the next, the door held, shut, and driving off. */
export const BEATS = { in: 2.2, door: 0.4, step: 0.7, gap: 0.8, hold: 0.25, shut: 0.4, out: 2 } as const;
/** Give Opal time to lower before the close-up bus enters. */
export const FIRST_BEATS = { ...BEATS, lead: 0.3, in: 1.05, gap: 0.65 } as const;

/** One visit: where the bus stops, how far off it starts and ends, and when each newcomer was asked for. */
export type Visit = { firstBus?: boolean; key: string; stop: { x: number; z: number }; from: number; to: number; asks: number[] };
/** `spin` is how far its wheels have turned, `pitch` its nose dipping as it brakes, `kneel` its lean to the kerb, `door` 0 shut to 1 open. */
export type BusFrame = { x: number; z: number; spin: number; pitch: number; kneel: number; door: number; shown: boolean };
/**
 * One newcomer: where it is, how its own feet have taken it (`pace`, `walked`), `aboard` 1 on the bus to 0 on the
 * floor, `grow` its size (0 until it is asked for), and `landed` once it is off and on its own.
 */
export type RiderFrame = { x: number; z: number; y: number; heading: number; pace: number; walked: number; aboard: number; grow: number; landed: boolean };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const span = (s: number, a: number, b: number) => clamp((s - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * When each newcomer starts to step off: once the bus has stopped and its door is open, and a gap after the one
 * before. One asked for later never changes what has already happened.
 */
export function offs(asks: readonly number[], firstBus = false): number[] {
  const stop = firstBus ? FIRST_BEATS.lead + FIRST_BEATS.in : BEATS.in;
  const gap = firstBus ? FIRST_BEATS.gap : BEATS.gap;
  const out: number[] = [];
  for (const a of asks) out.push(Math.max(Math.max(stop, a) + BEATS.door, (out[out.length - 1] ?? -Infinity) + gap));
  return out;
}

/** When the bus pulls away: the last is off, the door has been held a moment and shut. */
export const leaves = (asks: readonly number[], firstBus = false): number => (offs(asks, firstBus).at(-1) ?? BEATS.in) + BEATS.step + BEATS.hold + BEATS.shut;
/** How long the whole visit is. */
export const visitS = (asks: readonly number[], firstBus = false): number => leaves(asks, firstBus) + BEATS.out;
/** One newcomer's visit, start to end. */
export const ARRIVAL_S = visitS([0]);
/** One asked for `s` seconds in gets off this bus, unless it has started to leave. */
export const joins = (asks: readonly number[], s: number, firstBus = false): boolean => s < leaves(asks, firstBus);

/** How far open the door is: open for each one stepping off, and shut after the last. */
function door(s: number, v: Visit): number {
  let open = 0;
  for (const off of offs(v.asks, v.firstBus)) {
    const done = off + BEATS.step + BEATS.hold;
    open = Math.max(open, smooth(span(s, off - BEATS.door, off)) * (1 - smooth(span(s, done, done + BEATS.shut))));
  }
  return open;
}

/** Where the bus is `s` seconds into its visit. It brakes evenly to its stop and pulls away evenly. */
export function busAt(s: number, v: Visit): BusFrame {
  const go = leaves(v.asks, v.firstBus);
  const lead = v.firstBus ? FIRST_BEATS.lead : 0;
  const driveIn = v.firstBus ? FIRST_BEATS.in : BEATS.in;
  const u = clamp((s - lead) / driveIn);
  const w = clamp((s - go) / BEATS.out);
  const along = s < go ? v.from * (1 - (1 - u) ** 2) : v.from + v.to * w * w;
  // Its nose dips while it brakes, and it settles back once when it has stopped; pulling away, it sits back a little.
  const since = s - lead - driveIn;
  const dip = since < 0 ? smooth(span(s, lead, lead + 0.4)) : Math.exp(-since * 5) * Math.cos(since * 9);
  const squat = smooth(span(s, go, go + 0.3)) * (1 - smooth(span(s, go + 0.7, go + BEATS.out)));
  const open = door(s, v);
  return { x: v.stop.x - v.from + along, z: v.stop.z, spin: along / BUS.wheel, pitch: 0.016 * dip - 0.01 * squat, kneel: 0.022 * open, door: open, shown: s >= 0 && s < go + BEATS.out };
}

/** Where a newcomer lands: on the floor in front of the door. */
export const doorSpot = (v: Visit): { x: number; z: number } => ({ x: v.stop.x + BUS.door.x, z: v.stop.z + BUS.depth / 2 + BUS.kerb });

/**
 * Where the k-th newcomer is `s` seconds in. Until its turn it waits in the aisle behind those ahead of it, moving
 * up as each gets off; then it steps out of the door and down onto the floor.
 */
export function riderAt(s: number, v: Visit, k: number): RiderFrame {
  const all = offs(v.asks, v.firstBus);
  const gap = v.firstBus ? FIRST_BEATS.gap : BEATS.gap;
  const off = all[k]!;
  let ahead = 0;
  for (let i = 0; i < k; i++) ahead += 1 - smooth(span(s, all[i]!, all[i]! + gap));
  // Past the fifth place they stand closer: the bus is only so long.
  const back = Math.min(ahead, 5) * BUS.queue;
  const u = span(s, off, off + BEATS.step);
  const down = smooth(span(u, 0.3, 0.85));
  const out = BUS.depth / 2 + BUS.kerb - BUS.aisle;
  const moving = ahead > 0.02 && ahead < k - 0.02 && ahead % 1 > 0.02 && ahead % 1 < 0.98;
  return {
    x: busAt(s, v).x + BUS.door.x - back,
    z: v.stop.z + BUS.aisle + out * u,
    y: BUS.floor * (1 - down),
    // Waiting, it looks out at you, turned a little toward the door.
    heading: 0.45 * (1 - smooth(span(u, 0, 0.3))),
    pace: u > 0 && u < 1 ? 0.55 : moving ? 0.3 : 0,
    walked: (Math.min(k, 5) * BUS.queue - back) + out * u,
    aboard: 1 - down,
    grow: smooth(span(s, v.asks[k]!, v.asks[k]! + 0.25)),
    landed: s >= off + BEATS.step,
  };
}

/**
 * Who rides along: `seats` different figures out of a library of `library`, by their place in it. They follow from
 * the visit's key, so the same visit always has the same riders and another has others.
 */
export function ridersFor(key: string, seats: number, library: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const out: number[] = [];
  while (out.length < Math.min(seats, library)) {
    const i = Math.floor(next() * library);
    if (!out.includes(i)) out.push(i);
  }
  return out;
}
