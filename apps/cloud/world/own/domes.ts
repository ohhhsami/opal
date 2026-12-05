// Worlds people build, as they stand in the world everyone shares (plan/36-own-worlds.md). Each one that is public
// and has someone in it is a glass dome on a disc where its first visitor came from, with its name and how many are
// inside above it. Near, the world itself is inside the glass, small, with a dot for each person in it. Far off only
// the disc and the name are left. Clicking one says what it is and offers the way in.
import * as THREE from "three";
import type { OwnLive, OwnLiveSeen } from "@egg/schema/own-world";
import { OWN_MINI } from "@egg/schema/own-world";
import { WORLD } from "@egg/schema/world";
import { watchAppearance } from "../../frame/appearance.ts";
import { accent } from "../config.ts";
import type { Billboard, Ctx } from "../ctx.ts";
import { FONT, canvasOf, drawIcon, roundRect, paperTexture } from "../draw.ts";
import { el, icon, iconButton } from "../parts.ts";
import { getLives } from "./api.ts";
import { createMini, type Mini } from "./dome-mini.ts";

/** Near a dome what is inside is asked after every second. Otherwise the domes round the person, every five. */
const NEAR_MS = 1000, FAR_MS = 5000;
/** The glass is drawn within this of the view. Past it a dome is its disc and its name. */
const GLASS = 420;
/** Choosing a world from a list puts the person this far from its dome and this far above its disc, looking down a little and to one side of it, so the dome is in view beside them. */
export const STAND = 34, ABOVE = 12, ASIDE = 0.42, DOWN = -0.26;
/** How much of the glass is seen. */
const GLASSY = 0.3;
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
/** A dome is as large as its world is wide, within reason: a room 9 across, a wide field 15. */
export const domeRadius = (live: Pick<OwnLive, "width" | "length">): number => Math.min(15, Math.max(9, 8 * Math.sqrt(Math.max(live.width, live.length) / 40)));

type Dome = {
  live: OwnLive; group: THREE.Group; card: Billboard; said: string; mini: Mini; radius: number; phase: number;
  shell: THREE.Mesh; glass: THREE.MeshBasicMaterial; floor: THREE.MeshBasicMaterial; rim: THREE.MeshBasicMaterial; hoop: THREE.Mesh;
  /** Sent by the world as near enough to be shown what is inside. */
  near: boolean;
};

/** The card over a dome: the world's name, and how many are inside. */
function nameCard(live: OwnLive, colour: string): THREE.CanvasTexture {
  const { g } = canvasOf(640, 176);
  return paperTexture(g, (paper) => {
    g.fillStyle = paper.surface;
    roundRect(g, 6, 6, 628, 164, 44);
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = colour;
    g.stroke();
    g.fillStyle = paper.ink;
    g.textBaseline = "middle";
    g.font = `800 54px ${FONT}`;
    let name = live.name;
    while (name.length > 3 && g.measureText(name).width > 560) name = `${name.slice(0, -2).trimEnd()}…`;
    g.fillText(name, 40, 66);
    drawIcon(g, "together", 40, 104, 40, colour);
    g.fillStyle = paper.muted;
    g.font = `700 40px ${FONT}`;
    g.fillText(String(live.people), 92, 126);
  });
}

/** Set when the domes come up: shows a live world's dome, flying the person to it first when they are not near. */
let show: ((live: OwnLive) => void) | null = null;
export const showWorld = (live: OwnLive): void => show?.(live);

export function initDomes(ctx: Ctx, enter: (id: string) => void): void {
  const root = new THREE.Group();
  ctx.layers.things.add(root);
  const domes = new Map<string, Dome>();

  // What a dome is, in a glass card: its name, the line about it, whose it is, its kind and size, how many are in, and Enter.
  const title = el("strong", "own-card-title"), about = el("p", "own-card-about"), owner = el("span"), kind = el("span"), people = el("span");
  const go = el("button", "btn-primary", { type: "button" }, icon("door", 16), el("span", "", {}, "Enter"));
  const shut = iconButton("close", "Close");
  const card = el("aside", "own-card", { "aria-label": "World" }, el("div", "own-head", {}, title, shut), about,
    el("div", "meta", {}, el("span", "with-icon", {}, icon("person", 13), owner), el("span", "with-icon", {}, icon("cube", 13), kind), el("span", "with-icon", {}, icon("together", 13), people)), go);
  card.hidden = true;
  ctx.ui.append(card);
  let showing = "";
  const fillCard = (live: OwnLive): void => {
    title.textContent = live.name;
    about.textContent = live.about;
    about.hidden = !live.about;
    owner.textContent = live.owner;
    kind.textContent = `${cap(live.kind)} ${live.width} × ${live.length} × ${live.height}`;
    people.textContent = String(live.people);
  };
  const open = (live: OwnLive): void => { showing = live.id; fillCard(live); card.hidden = false; };
  const close = (): void => { showing = ""; card.hidden = true; };
  go.addEventListener("click", () => { if (showing) enter(showing); });
  shut.addEventListener("click", close);
  ctx.onEscape(() => { if (card.hidden) return false; close(); return true; });

  function make(live: OwnLive): Dome {
    const colour = accent(live.id);
    const radius = domeRadius(live);
    const group = new THREE.Group();
    group.position.set(live.x, live.y, live.z);
    const glass = new THREE.MeshBasicMaterial({ transparent: true, opacity: GLASSY, depthWrite: false, side: THREE.DoubleSide });
    const floor = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.94, side: THREE.DoubleSide });
    const stop = watchAppearance((dark) => {
      const surface = new THREE.Color(dark ? "#292743" : "#ffffff");
      glass.color.set(colour).lerp(surface, 0.62);
      floor.color.set(colour).lerp(surface, 0.9);
    });
    glass.addEventListener("dispose", stop);
    const rim = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.95 });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    shell.renderOrder = 6;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 56), floor);
    disc.rotation.x = -Math.PI / 2;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.26, 8, 72), rim);
    hoop.rotation.x = Math.PI / 2;
    const mini = createMini(live, radius);
    mini.group.visible = false;
    const picture = ctx.billboard(nameCard(live, colour), 16, 4.4, { fog: false });
    picture.position.y = radius + 4.4;
    group.add(disc, mini.group, shell, hoop, picture);
    root.add(group);
    const dome: Dome = { live, group, card: picture, said: `${live.name}|${live.people}`, mini, radius, phase: Math.random() * 6.28, shell, glass, floor, rim, hoop, near: false };
    ctx.pickables.add({ mesh: group, priority: 1, pick: () => open(dome.live) });
    return dome;
  }

  /** Takes what the world said of one live world: a dome is made for it, or the one there is brought up to date. */
  function take(live: OwnLive | OwnLiveSeen): Dome {
    let dome = domes.get(live.id);
    // A world made larger or smaller has another dome.
    if (dome && domeRadius(live) !== dome.radius) { remove(dome); dome = undefined; }
    if (!dome) domes.set(live.id, (dome = make(live)));
    dome.live = live;
    dome.group.position.set(live.x, live.y, live.z);
    const said = `${live.name}|${live.people}`;
    if (said !== dome.said) {
      dome.said = said;
      dome.card.material.map?.dispose();
      dome.card.material.map = nameCard(live, accent(live.id));
    }
    if ("band" in live) {
      dome.near = live.band === "near";
      if (live.mini && live.mini.key !== dome.mini.key()) dome.mini.build(live.mini);
      if (dome.near) {
        dome.mini.people(live.dots);
        dome.mini.motion(live.motion, live.now);
      }
    }
    if (showing === live.id) fillCard(live);
    return dome;
  }
  function remove(dome: Dome): void {
    dome.mini.dispose();
    ctx.drop(dome.group);
    domes.delete(dome.live.id);
  }

  /** A world chosen from a list and not yet among the domes read: kept until the next reading has it or not. */
  let wanted = "";
  const read = async (): Promise<void> => {
    if (document.visibilityState !== "visible") return;
    const reach = ctx.narrow ? WORLD.rangeNarrow : WORLD.range;
    const cx = Math.floor(ctx.me.pos.x / WORLD.cell), cz = Math.floor(ctx.me.pos.z / WORLD.cell);
    const have = [...domes.values()].map((d) => d.mini.key()).filter(Boolean);
    const { worlds } = await getLives({ x0: cx - reach, x1: cx + reach, z0: cz - reach, z1: cz + reach }, ctx.me.pos, have);
    const here = new Set(worlds.map((live) => live.id));
    for (const live of worlds) take(live);
    // The world chosen is among those read, or the person is there and it is not: either way it is no longer waited for.
    const sought = domes.get(wanted);
    if (here.has(wanted) || (sought && sought.group.position.distanceTo(ctx.me.pos) <= OWN_MINI.near)) wanted = "";
    for (const dome of [...domes.values()]) {
      if (here.has(dome.live.id) || dome.live.id === wanted) continue;
      if (showing === dome.live.id) close();
      remove(dome);
    }
  };
  // Asked again sooner while the person is near a dome, so the dots inside move as the people do.
  const nearOne = (): boolean => [...domes.values()].some((d) => d.group.position.distanceTo(ctx.me.pos) <= OWN_MINI.near);
  const loop = (): void => void read().catch(() => undefined).finally(() => setTimeout(loop, nearOne() ? NEAR_MS : FAR_MS));
  loop();

  show = (live) => {
    const dome = take(live);
    wanted = live.id;
    open(live);
    const at = dome.group.position;
    if (at.distanceTo(ctx.me.pos) <= STAND * 2 || ctx.me.rooted) return;
    // The person comes to stand on their own side of it.
    let ox = ctx.me.pos.x - at.x, oz = ctx.me.pos.z - at.z;
    const planar = Math.hypot(ox, oz);
    if (planar < 0.01) { ox = 0; oz = 1; } else { ox /= planar; oz /= planar; }
    const to = { x: at.x + ox * STAND, y: Math.min(ctx.me.limits.maxY, Math.max(ctx.me.limits.minY, at.y + ABOVE)), z: at.z + oz * STAND };
    void ctx.use.land?.load(to.x, to.z).catch(() => undefined);
    void ctx.use.fly.to({ ...to, yaw: Math.atan2(ox, oz) + ASIDE, pitch: DOWN, radius: 26 }, Math.min(2600, Math.max(900, Math.round(at.distanceTo(ctx.me.pos) * 9))));
  };

  ctx.frame((dt, t) => {
    for (const dome of domes.values()) {
      const far = ctx.camera.position.distanceTo(dome.group.position);
      const fade = ctx.fadeAt(far);
      dome.group.visible = fade > 0.02;
      if (!dome.group.visible) continue;
      // Far off: the disc and the name. Nearer: the glass. Near: the world inside it and its people.
      const glassy = far <= GLASS;
      const inside = dome.near && dome.mini.key() !== "" && ctx.me.pos.distanceTo(dome.group.position) <= OWN_MINI.near * 1.15;
      dome.shell.visible = glassy;
      dome.shell.scale.y = 1 + Math.sin(t * 0.8 + dome.phase) * 0.018;
      dome.mini.group.visible = inside;
      if (inside) { dome.mini.fade(fade); dome.mini.step(dt); }
      const chosen = showing === dome.live.id;
      dome.hoop.scale.setScalar(chosen ? 1.035 : 1);
      dome.glass.opacity = (inside ? 0.12 : GLASSY) * fade;
      dome.floor.opacity = 0.94 * fade;
      dome.rim.opacity = 0.95 * fade;
      dome.card.material.opacity = fade;
    }
  });
}
