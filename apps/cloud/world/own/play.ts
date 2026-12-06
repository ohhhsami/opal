// Play (plan/36-own-worlds.md). A visitor flies, as in the world everyone shares. Every free body has a button with
// its label in the panel, under Play; pressing one asks the world for that body, and when the world says it is theirs
// the person runs and jumps as it: this part then moves the person every frame, with the walking model. The rules run
// here too.
import * as THREE from "three";
import type { OwnScene, Spawn, Vec } from "@egg/schema/own-world";
import { CAMERA, VIEW } from "../config.ts";
import type { Ctx, Services } from "../ctx.ts";
import { el, icon, iconButton } from "../parts.ts";
import { heldMove } from "../player.ts";
import { BODY, bodySize, boxOf, v3 } from "./model.ts";
import { ownPanel } from "./panel.ts";
import { createRules } from "./rules.ts";
import { runningScene } from "./scene.ts";
import { drop, mayBuild, now, put, sharedShown, store, subscribe } from "./store.ts";
import { aroundOf, newWalker, push, settle, stepWalker, type Around, type Walker } from "./walk.ts";

/** How near a flying person must be to a body to be offered it: beside it, and about level with it. */
const TOUCH = { aside: 4.5, level: 7 } as const;
const START_EVERY_MS = 3000;

export function init(ctx: Ctx): void {
  if (!ctx.own) return;
  const me = ctx.me;
  const use = ctx.use as Partial<Services>;
  const myId = (): string => use.net?.id() ?? "";

  // The buttons that apply now, in the panel under Play: step into a free body, the one the person is beside first;
  // or, in a body, ready and leave. Whoever builds can also put the scene back as it starts.
  const enters = el("div", "own-enters", { role: "group", "aria-label": "Enter" });
  let entersDrawn = "";
  const ready = el("button", "btn", { type: "button", "aria-pressed": "false" }, icon("yes", 15), "Ready");
  const leave = el("button", "btn", { type: "button" }, icon("back", 15), "Leave");
  const reset = iconButton("undo", "Reset", { className: "btn" });
  const bar = ownPanel().actions;
  bar.append(enters, ready, leave);
  ownPanel().beside.append(reset);

  let walker: Walker | null = null;
  let body: Spawn | null = null;
  let around: Around | null = null;
  let offered: Spawn | null = null;
  let jumpAt = 0, wasJump = false;
  let startedAt = 0, askedStart = 0;

  const person = new THREE.Vector3();
  const rules = createRules({
    now, shared: sharedShown, running: runningScene, put,
    push(force: Vec) { if (walker) push(walker, v3(force), performance.now()); },
    teleport(at: Vec) {
      if (walker) { walker.at = v3(at); walker.vel = { x: 0, y: 0, z: 0 }; walker.groundY = NaN; walker.onGround = false; walker.carry = null; walker.jumpUp = walker.jumpVel = walker.jumpUntil = 0; }
      else me.pos.set(at[0], Math.max(me.limits.minY, at[1] - (BODY.height * BODY.scale) / 2), at[2]);
    },
  });

  const surroundings = (): void => {
    around = store.scene && store.world && body ? aroundOf(store.scene, sharedShown(), boxOf(store.world), body.jump) : null;
  };
  const stepOut = (): void => {
    if (!walker) return;
    walker = null;
    body = null;
    around = null;
    me.driver = null;
    me.firstPerson = 0;
    me.pos.y = Math.min(me.limits.maxY, me.pos.y + 2);
  };
  const stand = (spawn: Spawn): void => {
    walker = newWalker(v3(spawn.at), bodySize(spawn.scale));
    me.yaw = spawn.turn;
  };
  const stepIn = (spawn: Spawn): void => {
    body = spawn;
    stand(spawn);
    surroundings();
    jumpAt = 0;
    wasJump = false;
    me.firstPerson = spawn.view === "first" ? 1 : 0;
    me.pitch = spawn.view === "first" ? 0 : spawn.view === "top" ? CAMERA.pitchMin : -0.34;
    me.radius = spawn.view === "top" ? Math.max(me.radius, 60) : VIEW.radius;
    me.driver = drive;
    ctx.canvas.focus({ preventScroll: true });
  };

  /** The person, moved as the body they are in. */
  function drive(dt: number): void {
    if (!walker || !around || !body) return;
    const held = heldMove();
    const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    let x = -sin * held.forward + cos * held.right, z = -cos * held.forward - sin * held.right;
    const length = Math.hypot(x, z);
    if (length > 0.000001 && !me.rooted) { x /= length; z /= length; } else { x = 0; z = 0; }
    const clock = performance.now();
    if (held.jump && !wasJump) jumpAt = clock;
    wasJump = held.jump;
    settle(around, sharedShown(), now());
    stepWalker(walker, { x, z, sprint: held.sprint, jumpAt }, around, dt, clock);
    me.pos.set(walker.at.x, walker.at.y - walker.size.y / 2, walker.at.z);
    if (body.view === "first") me.firstPerson = 1;
    else if (body.view === "top") me.pitch = CAMERA.pitchMin;
  }

  /** Whose body this page's person is in, as the world has it. */
  const settleSeat = (): void => {
    const scene = store.scene;
    const id = myId();
    const mine = store.mode === "play" && scene && id ? scene.spawns.find((s) => store.shared.get(`seat:${s.id}`) === id) ?? null : null;
    if (!mine) { stepOut(); return; }
    if (!walker || body?.id !== mine.id) stepIn(mine);
    else { body = mine; surroundings(); }
  };

  const show = (): void => {
    const playing = store.mode === "play" && store.scene !== null;
    const inBody = walker !== null;
    const free = playing && !inBody ? store.scene!.spawns.filter((s) => typeof store.shared.get(`seat:${s.id}`) !== "string") : [];
    const first = free.find((s) => s.id === offered?.id) ?? free[0];
    const drawn = `${first?.id}>${free.map((s) => `${s.id}:${s.label}`).join("|")}`;
    if (drawn !== entersDrawn) {
      entersDrawn = drawn;
      enters.replaceChildren(...free.map((spawn) => {
        const label = spawn.label || "Player";
        const one = el("button", spawn === first ? "btn-primary own-enter" : "btn own-enter", { type: "button" }, icon("door", 16), el("span", "", {}, free.length === 1 ? `Enter ${label}` : label));
        if (free.length > 1) one.setAttribute("aria-label", `Enter ${label}`);
        one.addEventListener("click", () => {
          if (!use.net?.account()) { use.panel?.signIn(); return; }
          put(`seat:${spawn.id}`, myId());
        });
        return one;
      }));
    }
    enters.hidden = free.length === 0;
    ready.hidden = leave.hidden = !playing || !inBody;
    ready.setAttribute("aria-pressed", String(store.shared.get(`ready:${myId()}`) === true));
    reset.hidden = !playing || !mayBuild();
    bar.hidden = enters.hidden && ready.hidden;
  };

  ready.addEventListener("click", () => {
    const key = `ready:${myId()}`;
    if (store.shared.get(key) === true) drop(key);
    else put(key, true);
    ctx.canvas.focus({ preventScroll: true });
  });
  leave.addEventListener("click", () => { if (body) { drop(`ready:${myId()}`); drop(`seat:${body.id}`); } });
  reset.addEventListener("click", () => { store.send({ type: "own:reset" }); if (body) stand(body); });

  subscribe((what, detail) => {
    if (what === "scene" || what === "mode") {
      rules.load(store.mode === "play" ? (store.scene as OwnScene | null) : null, store.sceneId);
      // Going to build, the person leaves the body they were in.
      if (what === "mode" && store.mode === "build" && body) { drop(`ready:${myId()}`); drop(`seat:${body.id}`); stepOut(); }
    }
    if (what === "scene" || what === "mode" || (what === "shared" && (detail === undefined || detail.startsWith("seat:")))) settleSeat();
    else if (what === "shared" && detail?.startsWith("vis:")) surroundings();
    show();
  });
  ctx.on("tell", (told) => { if (told.type === "ready") settleSeat(); });

  addEventListener("keydown", (e) => {
    if (!walker || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])')) return;
    rules.key(e.key);
  });

  // A ring in the body's colour under whoever is in it: which body they are, and where a jump will come down.
  const rings = new Map<string, THREE.Mesh>();
  const ringFor = (spawn: Spawn): THREE.Mesh => {
    let ring = rings.get(spawn.id);
    if (!ring) {
      ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 36), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 1;
      ctx.layers.effects.add(ring);
      rings.set(spawn.id, ring);
    }
    (ring.material as THREE.MeshBasicMaterial).color.set(spawn.color);
    ring.scale.setScalar(bodySize(spawn.scale).x * 0.82);
    return ring;
  };

  ctx.frame(() => {
    const scene = store.scene;
    const playing = store.mode === "play" && scene !== null;
    for (const ring of rings.values()) ring.visible = false;
    if (!playing) { if (offered) { offered = null; show(); } return; }

    // The scene starts when the first person is there, unless it waits for everyone to be ready.
    const running = runningScene();
    const clock = performance.now();
    if (!running && store.heardAt > 0 && use.net?.account() && clock - askedStart > START_EVERY_MS && (!scene.settings.startOnReady || rules.ready())) {
      askedStart = clock;
      put("scene", { id: store.sceneId, at: now() });
    }
    // A scene that starts again puts everyone back where their body begins.
    if (running && running.at !== startedAt) { if (startedAt && body) stand(body); startedAt = running.at; }

    if (walker) person.set(walker.at.x, walker.at.y, walker.at.z);
    else person.set(me.pos.x, me.pos.y + (BODY.height * BODY.scale) / 2, me.pos.z);
    rules.frame(person);

    let near: Spawn | null = null, nearest = Infinity;
    for (const spawn of scene.spawns) {
      const who = store.shared.get(`seat:${spawn.id}`);
      const size = bodySize(spawn.scale);
      if (typeof who === "string") {
        const at = who === myId() ? me.pos : use.net?.drawnAt(who) ?? null;
        if (at) { const ring = ringFor(spawn); ring.visible = true; ring.position.set(at.x, at.y + 0.06, at.z); }
        continue;
      }
      if (walker) continue;
      const aside = Math.hypot(me.pos.x - spawn.at[0], me.pos.z - spawn.at[2]);
      if (aside <= Math.max(size.x, size.z) / 2 + TOUCH.aside && Math.abs(me.pos.y - (spawn.at[1] - size.y / 2)) <= Math.max(size.y, TOUCH.level) && aside < nearest) { near = spawn; nearest = aside; }
    }
    if (near?.id !== offered?.id || near?.label !== offered?.label) { offered = near; show(); }
  });
  show();
}
