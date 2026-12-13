// The line to the world: one socket, kept up, that says where the person is and hears of people near them.
// Every message goes on to the other parts as a `tell`; the line coming up or going down as a `net`.
import type * as THREE from "three";
import { WORLD_TALK, type Person, type WorldSend, type WorldTell } from "@egg/schema/world";
import { inEgg, socketUrl, token } from "./api.ts";
import { getEntry } from "./own/api.ts";
import type { Ctx } from "./ctx.ts";

/** Where each other person's figure is drawn now. people.ts keeps it; `drawnAt` reads it. */
export const drawn = new Map<string, THREE.Vector3>();

const RETRY = { first: 1000, grow: 1.7, most: 12_000 };
/** The world answers this by itself, without waking: it keeps a window that is not being drawn on the line. */
const PING_MS = 30_000;
/** The same person came in through another window: the world closes this one with this code. */
const SUPERSEDED = 1012;
const round = (v: number): number => Math.round(v * 1e4) / 1e4;
const LAST_ROOM = "egg-world-room";
const roomOf = (value: string | null): number | undefined => value && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : undefined;
function lastRoom(): number | undefined {
  try { return roomOf(sessionStorage.getItem(LAST_ROOM)); } catch { return undefined; }
}

export function init(ctx: Ctx): void {
  const people = new Map<string, Person>();
  let socket: WebSocket | null = null;
  let up = false;
  let replaced = false;
  let delay = 0;
  let timer = 0;
  let sentAt = 0;
  let id = "";
  let account: { id: string; name: string } | null = null;
  let name = "";
  let guest = false;
  let invited = ctx.own ? undefined : roomOf(new URLSearchParams(location.search).get("room"));
  let room = ctx.own ? undefined : invited ?? lastRoom();
  const focus: { chat?: string; follow?: string } = {};

  const send = (message: WorldSend): boolean => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };
  const here = (): void => {
    sentAt = performance.now();
    const { pos, yaw, moving } = ctx.me;
    // The creature the person chose goes with where they are, so everyone draws them as it.
    send({ type: "here", x: round(pos.x), y: round(pos.y), z: round(pos.z), heading: round(yaw), moving, ...(ctx.me.look ? { look: ctx.me.look } : {}), ...focus });
  };

  const hear = (data: unknown): void => {
    if (typeof data !== "string") return;
    let told: WorldTell;
    try { told = JSON.parse(data) as WorldTell; } catch { return; }
    if (!told || typeof told.type !== "string") return;
    if (told.type === "ready") {
      id = told.id; account = told.me; name = told.name; guest = told.guest;
      if (told.room) {
        room = told.room;
        if (invited && invited !== room) ctx.toast("Joined another room");
        invited = undefined;
        try { sessionStorage.setItem(LAST_ROOM, String(room)); } catch { /* storage can be blocked in a frame */ }
      }
    }
    else if (told.type === "people") { people.clear(); for (const person of told.people) people.set(person.id, person); }
    else if (told.type === "person") people.set(told.person.id, told.person);
    else if (told.type === "gone") people.delete(told.id);
    ctx.emit("tell", told);
  };

  const reopen = (): void => {
    const url = new URL(location.href);
    if (inEgg) url.hash = new URLSearchParams(token ? { egg: "", t: token } : { egg: "" }).toString();
    history.replaceState(null, "", url);
    location.reload();
  };
  const retry = (): void => {
    if (timer || replaced) return;
    delay = delay ? Math.min(RETRY.most, Math.round(delay * RETRY.grow)) : RETRY.first;
    timer = window.setTimeout(() => { timer = 0; connect(); }, delay);
  };
  const connect = (): void => {
    clearTimeout(timer);
    timer = 0;
    replaced = false;
    let ws: WebSocket;
    try { ws = new WebSocket(socketUrl(room)); } catch { retry(); return; }
    socket = ws;
    ws.addEventListener("open", () => {
      if (socket !== ws) return;
      delay = 0;
      up = true;
      ctx.emit("net", { connected: true });
      here();
    });
    ws.addEventListener("message", (e) => { if (socket === ws) hear(e.data); });
    ws.addEventListener("close", (e) => {
      if (socket !== ws) return;
      socket = null;
      // Two windows of one person would otherwise take the line from each other for ever. This one waits to be looked at again.
      replaced = e.code === SUPERSEDED;
      if (up) { up = false; ctx.emit("net", { connected: false }); }
      if (ctx.own && e.code === 4003) return reopen();
      // A person who lost access while offline sees the lobby on their next handshake.
      if (ctx.own && !replaced && e.code === 1006) {
        void getEntry(ctx.own).then(({ entry }) => { if (entry !== "enter") reopen(); else retry(); }, retry);
        return;
      }
      if (replaced) ctx.toast("Open in another window");
      retry();
    });
  };
  const back = (): void => { if (replaced && !socket && document.visibilityState === "visible") connect(); };
  addEventListener("focus", back);
  document.addEventListener("visibilitychange", back);

  ctx.on("named", (named) => { if (guest) name = named.name; });
  // A new creature is told at once, not at the next move.
  ctx.on("look", () => { if (up) here(); });

  ctx.frame(() => {
    if (up && performance.now() - sentAt >= (ctx.me.moving ? WORLD_TALK.movingMs : WORLD_TALK.restingMs)) here();
  });
  setInterval(() => { if (up && socket?.readyState === WebSocket.OPEN) socket.send("ping"); }, PING_MS);

  ctx.use.net = {
    send,
    connected: () => up,
    room: () => room,
    focus: (kind, who) => { if (!ctx.own) focus[kind] = who; },
    id: () => id,
    account: () => account,
    name: () => name,
    guest: () => guest,
    people: () => people,
    drawnAt: (who) => (who && who === id ? ctx.me.pos : drawn.get(who) ?? null),
  };
  // A built world's arrival comes from its scene. Reporting the studio's initial position
  // can root a new camera or screen share outside everyone's hearing distance.
  if (ctx.own) ctx.on("meta", () => { if (!socket && !timer && !replaced) connect(); });
  else connect();
}
