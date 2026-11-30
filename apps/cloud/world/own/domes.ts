// Worlds of people's own, as they stand in the world everyone shares (plan/36-own-worlds.md): each one that is
// public and has someone in it is a small glass dome on a disc, where its first visitor came from, with its box
// inside and its name above. Clicking one says what it is and offers the way in.
import * as THREE from "three";
import type { OwnLive } from "@egg/schema/own-world";
import { WORLD } from "@egg/schema/world";
import { STYLE, accent } from "../config.ts";
import type { Billboard, Ctx } from "../ctx.ts";
import { FONT, canvasOf, drawIcon, roundRect, textureOf } from "../draw.ts";
import { el, icon } from "../panel.ts";
import { getLives } from "./api.ts";

const EVERY_MS = 5000;
const RADIUS = 13;
type Dome = { live: OwnLive; group: THREE.Group; card: Billboard; said: string; glass: THREE.Material[] };

/** The card over a dome: the world's name, and how many are inside. */
function nameCard(live: OwnLive, colour: string): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(640, 176);
  g.fillStyle = "rgba(255,255,255,0.96)";
  roundRect(g, 6, 6, 628, 164, 28);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = colour;
  g.stroke();
  g.fillStyle = STYLE.ink;
  g.textBaseline = "middle";
  g.font = `800 56px ${FONT}`;
  const name = live.name.length > 18 ? `${live.name.slice(0, 17)}…` : live.name;
  g.fillText(name, 36, 66, 568);
  drawIcon(g, "together", 36, 104, 40, colour);
  g.fillStyle = STYLE.muted;
  g.font = `700 40px ${FONT}`;
  g.fillText(String(live.people), 88, 126);
  return textureOf(canvas);
}

export function initDomes(ctx: Ctx, enter: (id: string) => void): void {
  const root = new THREE.Group();
  ctx.layers.things.add(root);
  const domes = new Map<string, Dome>();

  // What a dome is, in a small glass card: its name, the line about it, whose it is, and Enter.
  const title = el("strong", "own-card-title"), about = el("p", "own-card-about"), owner = el("span"), people = el("span");
  const go = el("button", "btn-primary", { type: "button" }, icon("door", 16), "Enter");
  const shut = el("button", "btn-quiet btn-icon", { type: "button", "aria-label": "Close" }, icon("close", 16));
  const card = el("aside", "own-card", { "aria-label": "World" }, el("div", "own-head", {}, title, shut), about, el("div", "meta", {}, el("span", "with-icon", {}, icon("person", 13), owner), el("span", "with-icon", {}, icon("together", 13), people)), go);
  card.hidden = true;
  ctx.ui.append(card);
  let showing = "";
  const fillCard = (live: OwnLive): void => {
    title.textContent = live.name;
    about.textContent = live.about;
    about.hidden = !live.about;
    owner.textContent = live.owner;
    people.textContent = String(live.people);
  };
  const open = (live: OwnLive): void => { showing = live.id; fillCard(live); card.hidden = false; };
  const close = (): void => { showing = ""; card.hidden = true; };
  go.addEventListener("click", () => { if (showing) enter(showing); });
  shut.addEventListener("click", close);
  ctx.onEscape(() => { if (card.hidden) return false; close(); return true; });

  function make(live: OwnLive): Dome {
    const colour = accent(live.id);
    const group = new THREE.Group();
    group.position.set(live.x, live.y, live.z);
    const glassy = new THREE.MeshBasicMaterial({ color: STYLE.white, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    const floor = new THREE.MeshBasicMaterial({ color: STYLE.white, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const rim = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.95 });
    const lines = new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.9 });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), glassy);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 48), floor);
    disc.rotation.x = -Math.PI / 2;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.28, 8, 64), rim);
    hoop.rotation.x = Math.PI / 2;
    // The world inside it: its box, small enough to fit under the glass.
    const most = Math.max(live.width, live.length, live.height * 1.6, 1);
    const k = (RADIUS * 1.15) / most;
    const inner = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(live.width * k, live.height * k, live.length * k)), lines);
    inner.position.y = (live.height * k) / 2 + 0.2;
    group.add(disc, shell, hoop, inner);
    const picture = ctx.billboard(nameCard(live, colour), 16, 4.4, { fog: false });
    picture.position.y = RADIUS + 4.6;
    group.add(picture);
    root.add(group);
    const dome: Dome = { live, group, card: picture, said: `${live.name}|${live.people}`, glass: [glassy, floor, rim, lines, picture.material] };
    ctx.pickables.add({ mesh: group, priority: 1, pick: () => open(dome.live) });
    return dome;
  }

  const read = async (): Promise<void> => {
    if (document.visibilityState !== "visible") return;
    const reach = ctx.narrow ? WORLD.rangeNarrow : WORLD.range;
    const cx = Math.floor(ctx.me.pos.x / WORLD.cell), cz = Math.floor(ctx.me.pos.z / WORLD.cell);
    const { worlds } = await getLives({ x0: cx - reach, x1: cx + reach, z0: cz - reach, z1: cz + reach });
    const here = new Set<string>();
    for (const live of worlds) {
      here.add(live.id);
      const was = domes.get(live.id);
      if (!was) { domes.set(live.id, make(live)); continue; }
      was.live = live;
      was.group.position.set(live.x, live.y, live.z);
      const said = `${live.name}|${live.people}`;
      if (said !== was.said) {
        was.said = said;
        was.card.material.map?.dispose();
        was.card.material.map = nameCard(live, accent(live.id));
      }
      if (showing === live.id) fillCard(live);
    }
    for (const [id, dome] of domes) {
      if (here.has(id)) continue;
      ctx.drop(dome.group);
      domes.delete(id);
      if (showing === id) close();
    }
  };
  const poll = (): void => void read().catch(() => undefined);
  setInterval(poll, EVERY_MS);
  poll();

  // Far domes fade as everything in the world does.
  const base = [0.3, 0.9, 0.95, 0.9, 1];
  ctx.frame(() => {
    for (const dome of domes.values()) {
      const fade = ctx.fadeAt(ctx.camera.position.distanceTo(dome.group.position));
      dome.group.visible = fade > 0.02;
      dome.glass.forEach((material, i) => { material.opacity = base[i]! * fade; });
    }
  });
}
