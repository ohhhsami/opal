// The bus that brings a newcomer (plan/15-spatial-shell.md, "Bus arrival"): a plain city shuttle in the room's
// materials. A white body with soft corners, large windows you see its riders through, one band in the egg's
// accent above them, wheels in deep ink that turn with the floor covered, and a door on the side toward you that slides open.
// It is built in its own frame: its middle on the floor, its nose along +x (engine/arrival.ts has its measures).
import { CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, Path, PlaneGeometry, Shape } from "three/webgpu";
import type { BufferGeometry, Material } from "three/webgpu";
import { BUS } from "../../engine/arrival.ts";
import type { BusFrame } from "../../engine/arrival.ts";
import { GEO } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { rounded } from "./roundedBlock.ts";

const L = BUS.length;
const D = BUS.depth;
const H = BUS.height;
/** How thick its walls are, how far its windows reach up, and how round the wheel arches are cut. */
const WALL = 0.03;
const EDGE = 0.012;
const TOP = 1.14;
const ARCH = 0.205;
const DOOR = { y0: 0.24, y1: TOP };
/** How high its band runs. */
const BAND = 1.212;
/** Deep ink for tyres and the glass at its ends: a dark violet, never grey. */
const INK = "#2a1b3d";

/** A rounded rectangle from (x0, y0) to (x1, y1), as a hole or an outline. */
function box<T extends Path>(p: T, x0: number, y0: number, x1: number, y1: number, r: number): T {
  p.moveTo(x0 + r, y0);
  p.lineTo(x1 - r, y0);
  p.quadraticCurveTo(x1, y0, x1, y0 + r);
  p.lineTo(x1, y1 - r);
  p.quadraticCurveTo(x1, y1, x1 - r, y1);
  p.lineTo(x0 + r, y1);
  p.quadraticCurveTo(x0, y1, x0, y1 - r);
  p.lineTo(x0, y0 + r);
  p.quadraticCurveTo(x0, y0, x0 + r, y0);
  return p;
}

/** The bus from the side: soft corners, rounder at the roof, and an arch cut over each wheel. */
function silhouette(): Shape {
  const s = new Shape();
  const x0 = -L / 2 + EDGE, x1 = L / 2 - EDGE, y0 = BUS.clear + EDGE, y1 = H - EDGE;
  const low = 0.12, high = 0.2;
  const dip = Math.asin((y0 - BUS.wheel) / ARCH);
  s.moveTo(x0 + low, y0);
  for (const ax of BUS.axles) {
    s.lineTo(ax - Math.cos(dip) * ARCH, y0);
    s.absarc(ax, BUS.wheel, ARCH, Math.PI - dip, dip, true);
  }
  s.lineTo(x1 - low, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + low);
  s.lineTo(x1, y1 - high);
  s.quadraticCurveTo(x1, y1, x1 - high, y1);
  s.lineTo(x0 + high, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - high);
  s.lineTo(x0, y0 + low);
  s.quadraticCurveTo(x0, y0, x0 + low, y0);
  return s;
}

const soft = (shape: Shape, depth: number) => new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: EDGE, bevelThickness: EDGE, bevelSegments: 4, curveSegments: 14 });

/** One side of the bus, with its windows cut out, and its doorway on the side toward you. */
function wall(door: boolean): BufferGeometry {
  const s = silhouette();
  const half = BUS.window / 2;
  for (const x of BUS.windows) s.holes.push(box(new Path(), x - half, BUS.sill, x + half, TOP, 0.06));
  const w = BUS.door.w / 2;
  s.holes.push(box(new Path(), BUS.door.x - w, door ? DOOR.y0 : BUS.sill, BUS.door.x + w, DOOR.y1, 0.05));
  return soft(s, WALL - EDGE * 2).translate(0, 0, EDGE);
}

/** Everything between its sides, as one hoop: the roof, both ends, and the floor with the wheels' tunnels through it. */
function hoop(): BufferGeometry {
  const s = silhouette();
  s.holes.push(box(new Path(), -L / 2 + 0.07, BUS.floor, L / 2 - 0.07, H - 0.08, 0.12));
  const deep = D - WALL * 2;
  return new ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -deep / 2);
}

/** The door's leaf: a frame, nearly all glass. */
function leaf(): BufferGeometry {
  const w = BUS.door.w / 2 + 0.02, h = (DOOR.y1 - DOOR.y0) / 2 + 0.02;
  const s = box(new Shape(), -w, -h, w, h, 0.06);
  s.holes.push(box(new Path(), -w + 0.05, -h + 0.07, w - 0.05, h - 0.05, 0.04));
  return soft(s, 0.012);
}

let parts: ReturnType<typeof build> | null = null;
function build() {
  const across = <G extends BufferGeometry>(g: G): G => g.rotateX(Math.PI / 2) as G;
  return {
    near: wall(true).translate(0, 0, D / 2 - WALL),
    far: wall(false).translate(0, 0, -D / 2),
    hoop: hoop(),
    leaf: leaf(),
    // The panes of each side, set just inside its wall, and the one in the door.
    pane: new PlaneGeometry(1, 1),
    glint: new PlaneGeometry(0.035, 0.34),
    // The band: a strip along the side.
    band: rounded(1, 0.1, 0.02, 0.008, 0.003),
    tyre: across(new CylinderGeometry(BUS.wheel, BUS.wheel, 0.13, 40)),
    rim: across(new CylinderGeometry(BUS.wheel * 0.46, BUS.wheel * 0.46, 0.135, 32)),
    nut: across(new CylinderGeometry(0.02, 0.02, 0.14, 12)),
    pod: rounded(0.95, 0.5, 0.1, 0.05, 0.02).rotateX(-Math.PI / 2),
    // The flat of its roof, which holds the sky.
    top: rounded(L - 0.42, D - 0.1, 0.16, 0.006, 0.004).rotateX(-Math.PI / 2),
  };
}

export type Bus = { group: Group; seats: Group[]; pose(f: BusFrame): void; dispose(): void };

/** Builds one bus. Its shapes are made once and shared; `dispose` gives back only what is this bus's own. */
export function makeBus(mats: Materials): Bus {
  const geo = (parts ??= build());
  // It stands far back, where the room's haze would wash it out: its own materials are the room's, without the haze.
  const own: Material[] = [];
  const clear = <M extends Material & { fog: boolean }>(m: M): M => {
    const c = m.clone();
    c.fog = false;
    own.push(c);
    return c;
  };
  const white = clear(mats.tile("#ffffff"));
  const ink = clear(mats.tile(INK));
  const band = clear(mats.tint);
  // Its roof is seen along its length, almost edge on, where a lacquer would only mirror the room: it is matt.
  const roof = clear(white);
  roof.clearcoat = 0;
  roof.roughness = 0.95;
  // Glass you see the riders through: clear, with a breath of the sky in it and slants of light on it.
  const glass = new MeshPhysicalNodeMaterial({ roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false, fog: false });
  glass.color.set("#cfe6ff");
  const sky = new MeshPhysicalNodeMaterial({ roughness: 0.2, metalness: 0, transparent: true, opacity: 0.62, side: DoubleSide, depthWrite: false, fog: false });
  sky.color.set("#8fc4ff");
  // Seen from across the room its roof is a thin line against a white room: it holds the sky's blue, so the line is there.
  const lid = new MeshPhysicalNodeMaterial({ roughness: 0.95, metalness: 0, fog: false });
  lid.color.set("#cfe2ff");
  const light = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide, fog: false });
  light.color.set("#ffffff");

  const group = new Group();
  const body = new Group();
  group.add(body);
  const add = (to: Group, g: BufferGeometry, m: Material, at: [number, number, number], cast = true): Mesh => {
    const mesh = new Mesh(g, m);
    mesh.position.set(...at);
    mesh.castShadow = cast;
    to.add(mesh);
    return mesh;
  };
  add(body, geo.far, white, [0, 0, 0]);
  add(body, geo.hoop, roof, [0, 0, 0]);
  add(body, geo.near, white, [0, 0, 0]);
  add(body, geo.top, lid, [0, H - 0.006, 0], false);
  add(body, geo.pod, lid, [-0.25, H + 0.02, 0]);

  // The side panes: one along each side behind its windows. The door has its own.
  const tall = TOP - BUS.sill;
  const rear = BUS.windows[0] - BUS.window / 2;
  const front = BUS.windows[BUS.windows.length - 1]! + BUS.window / 2;
  const pane = (to: Group, x0: number, x1: number, y0: number, y1: number, z: number) => {
    const m = add(to, geo.pane, glass, [(x0 + x1) / 2, (y0 + y1) / 2, z], false);
    m.scale.set(x1 - x0, y1 - y0, 1);
    m.renderOrder = 2;
    return m;
  };
  // The far side's is deeper in colour, so the windows read as a band from across the room and the riders stand out against it.
  pane(body, rear, BUS.door.x + BUS.door.w / 2, BUS.sill, TOP, -D / 2 + WALL / 2).material = sky;
  pane(body, rear, front, BUS.sill, TOP, D / 2 - WALL / 2);
  for (const [x, lean] of [[BUS.windows[0] + 0.1, 0.42], [BUS.windows[2] - 0.12, 0.42], [BUS.windows[2] - 0.04, 0.42]] as const) {
    const g = add(body, geo.glint, light, [x, BUS.sill + tall * 0.55, D / 2 + 0.002], false);
    g.rotation.z = lean;
    g.renderOrder = 3;
  }
  // Its ends: dark glass across the front and the back.
  for (const side of [1, -1]) {
    const screen = add(body, geo.pane, ink, [side * (L / 2 + 0.003), (BUS.sill + TOP) / 2 - 0.04, 0], false);
    screen.rotation.y = side * Math.PI / 2;
    screen.scale.set(D - 0.2, tall - 0.08, 1);
    const lamp = add(body, GEO.sphere, mats.tile(side > 0 ? "#ffe9a3" : "#ff5a5f"), [side * (L / 2 - 0.012), 0.36, D / 2 - 0.16], false);
    lamp.scale.set(0.03, 0.045, 0.06);
  }

  // The band in the egg's accent: along each side above the windows, where it shows over whatever stands in front.
  for (const side of [1, -1]) add(body, geo.band, band, [0, BAND, side * (D / 2 + 0.001)], false).scale.x = L - 0.26;

  // The door slides back along the side, over the window behind it.
  const door = new Group();
  body.add(door);
  add(door, geo.leaf, white, [0, 0, 0]);
  pane(door, -BUS.door.w / 2 + 0.03, BUS.door.w / 2 - 0.03, -(DOOR.y1 - DOOR.y0) / 2 + 0.05, (DOOR.y1 - DOOR.y0) / 2 - 0.03, 0.006);
  const shine = add(door, geo.glint, light, [-0.06, 0.12, 0.014], false);
  shine.rotation.z = 0.42;
  shine.renderOrder = 3;

  // A seat by each window, on the far side, and the driver's at the front.
  const seats = [...BUS.windows.map((x) => [x, BUS.seats] as const), [BUS.driver, BUS.seats - 0.02] as const].map(([x, z]) => {
    const seat = new Group();
    seat.position.set(x, BUS.floor, z);
    body.add(seat);
    return seat;
  });

  // The wheels stay on the floor while the body settles on them.
  const wheels = BUS.axles.flatMap((x) => [1, -1].map((side) => {
    const wheel = new Group();
    wheel.position.set(x, BUS.wheel, side * (D / 2 - 0.085));
    add(wheel, geo.tyre, ink, [0, 0, 0]);
    add(wheel, geo.rim, white, [0, 0, 0], false);
    for (const k of [0, 1, 2]) add(wheel, geo.nut, band, [Math.cos((k * Math.PI * 2) / 3) * 0.042, Math.sin((k * Math.PI * 2) / 3) * 0.042, 0], false);
    group.add(wheel);
    return wheel;
  }));

  const pool = new Mesh(GEO.floor, mats.contact);
  pool.position.y = 0.012;
  pool.scale.set(L + 0.9, 1, D + 0.9);
  pool.renderOrder = 1;
  group.add(pool);

  const pose = (f: BusFrame) => {
    group.position.set(f.x, 0, f.z);
    // Its nose dips as it brakes, and it leans a little to the kerb while its door is open.
    body.rotation.set(f.kneel, 0, -f.pitch);
    const open = Math.min(1, f.door * 1.15);
    door.position.set(BUS.door.x - open * (BUS.door.w + 0.03), (DOOR.y0 + DOOR.y1) / 2, D / 2 + 0.014 + Math.min(1, f.door * 5) * 0.022);
    for (const w of wheels) w.rotation.z = -f.spin;
  };
  return { group, seats, pose, dispose: () => { for (const m of [glass, sky, lid, light, ...own]) m.dispose(); } };
}
