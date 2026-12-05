// The second half of the world's walk (try-world.ts): a table of its own for each share of a game, with its count
// above the host, and worlds people build as they are seen from the shared world: live, with a miniature and a dot
// for each person inside, found by searching, and gone when the last one leaves.
import * as Y from "yjs";
import type { OwnLive, OwnLiveSeen, OwnSeen } from "@egg/schema/own-world";
import type { Share, WorldTell } from "@egg/schema/world";

type Person = { name: string; id: string; bearer: Record<string, string>; visit: string };
type Line = { ws: WebSocket; seen: WorldTell[]; ready: Promise<void>; send: (m: unknown) => void; at: (x: number, z?: number) => void; got: <T extends WorldTell["type"]>(type: T) => Extract<WorldTell, { type: T }>[]; id: () => string };
export type Kit = {
  base: string; check: (name: string, ok: unknown, detail?: unknown) => void; wait: (ms: number) => Promise<void>;
  call: (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any }>;
  enter: (token?: string) => Line; ada: Person; bo: Person; games: string[];
};

/** A seat at one table of a thing: the thing's own socket, as the frame holds it. */
function sit(base: string, thing: string, room: string, token?: string) {
  const query = new URLSearchParams({ ...(room ? { room } : {}), ...(token ? { t: token } : {}) }).toString();
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/s/${thing}/room${query ? `?${query}` : ""}`);
  ws.binaryType = "arraybuffer";
  const doc = new Y.Doc();
  let role = "";
  const open = new Promise<boolean>((resolve) => {
    ws.onerror = () => resolve(false);
    ws.onclose = () => resolve(false);
    ws.onmessage = (e) => {
      if (typeof e.data !== "string") { const data = new Uint8Array(e.data as ArrayBuffer); if (data[0] === 0) Y.applyUpdate(doc, data.subarray(1), "remote"); return; }
      const m = JSON.parse(e.data) as { type: string; role?: string };
      if (m.type === "hello") role = m.role ?? "";
      if (m.type === "synced") resolve(true);
    };
  });
  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === "remote" || ws.readyState !== WebSocket.OPEN) return;
    const out = new Uint8Array(update.length + 1);
    out.set(update, 1);
    ws.send(out);
  });
  const state = doc.getMap<unknown>("state");
  return { ws, open, role: () => role, set: (key: string, value: unknown) => state.set(key, value), all: () => state.toJSON() as Record<string, unknown> };
}

async function tables(k: Kit): Promise<void> {
  const { base, check, wait, call, enter, ada, bo } = k;
  const game = k.games[0]!;
  const a = enter(ada.visit), b = enter(bo.visit);
  await Promise.all([a.ready, b.ready]);
  // Far apart, so neither is inside the other's circle.
  a.at(-4000); b.at(4000); await wait(300);
  a.send({ type: "share:start", kind: "game", thing: game, video: false, audio: false });
  b.send({ type: "share:start", kind: "game", thing: game, video: false, audio: false });
  await wait(500);
  const shareOf = (line: Line, host: string): Share | undefined => line.got("share").filter((m) => m.share.host === host && m.share.kind === "game").at(-1)?.share;
  const first = shareOf(b, a.id()), second = shareOf(a, b.id());
  check("two shares of one game are two shares, each with nobody at its table yet", !!first && !!second && first.id !== second.id && first.seated === 0 && first.thing?.id === game, { first, second });
  if (!first || !second) return;

  const ada1 = sit(base, game, first.id, ada.visit), bo1 = sit(base, game, first.id, bo.visit), bo2 = sit(base, game, second.id, bo.visit), everyone = sit(base, game, "", bo.visit), guest1 = sit(base, game, first.id);
  check("a table opens for whoever has its name", (await Promise.all([ada1.open, bo1.open, bo2.open, everyone.open, guest1.open])).every(Boolean));
  check("at a table whoever is signed in plays, a guest watches, and the thing's own room is as its owner set it", ada1.role() === "owner" && bo1.role() === "edit" && guest1.role() === "view" && everyone.role() === "view", [ada1.role(), bo1.role(), guest1.role(), everyone.role()]);
  ada1.set("board", "x in the corner"); await wait(200);
  bo1.set("turn", "o"); await wait(400);
  check("two people at one table share its state", bo1.all().board === "x in the corner" && ada1.all().turn === "o" && guest1.all().turn === "o", [ada1.all(), bo1.all()]);
  check("another share of the same game is another table, and the thing's own room is neither", Object.keys(bo2.all()).length === 0 && everyone.all().board === undefined, [bo2.all(), everyone.all()]);
  bo2.set("board", "a different game"); await wait(400);
  check("what happens at one table stays at it", ada1.all().board === "x in the corner" && bo2.all().board === "a different game");
  const late = sit(base, game, first.id, bo.visit); await late.open; await wait(200);
  check("a table keeps its state for whoever sits down later", late.all().board === "x in the corner" && late.all().turn === "o", late.all());
  late.ws.close(); await wait(300);

  const count = async (room: string): Promise<number> => (await call("GET", `/s/${game}/room-count?room=${room}`)).json.here as number;
  check("a table counts its people: an account once, a guest once", (await count(first.id)) === 3 && (await count(second.id)) === 1, [await count(first.id), await count(second.id)]);
  check("the game above its host says how many are at its table, to everyone", shareOf(b, a.id())?.seated === 3 && shareOf(a, b.id())?.seated === 1, [shareOf(b, a.id())?.seated, shareOf(a, b.id())?.seated]);
  bo1.ws.close(); guest1.ws.close(); await wait(600);
  check("and counts down as they leave", shareOf(b, a.id())?.seated === 1 && (await count(first.id)) === 1, [shareOf(b, a.id())?.seated, await count(first.id)]);
  check("a table's name is 8 to 40 safe characters", (await call("GET", `/s/${game}/room-count?room=no`)).status === 400 && !(await sit(base, game, "no/../way").open));
  for (const s of [ada1, bo2, everyone]) s.ws.close();
  for (const s of [a, b]) s.ws.close();
  await wait(300);
}

async function domes(k: Kit): Promise<void> {
  const { base, check, wait, call, ada, bo } = k;
  const made = await call("POST", "/worlds", { name: `Garden ${ada.name}`, about: "Paths and a pond", kind: "room", size: "medium" }, ada.bearer);
  const id = made.json.world?.id as string;
  check("a world is made, private", /^[a-z2-7]{16}$/.test(id ?? "") && made.json.world.visibility === "private", made.json);
  if (!id) return;
  const scene = (await call("GET", `/worlds/${id}/scenes/main`)).json as { scene: any; version: number };
  const built = { ...scene.scene, blocks: [...scene.scene.blocks, ...Array.from({ length: 6 }, (_, i) => ({ id: `wall-${i}`, at: [-12.5 + i * 5, 2.5, -15], size: [5, 5, 5], material: { color: "#ff4fa8" } }))], screens: [{ id: "sign", at: [0, 8, -17], size: [12, 6, 0.2], html: "<p>Welcome</p>" }] };
  const wrote = await call("PUT", `/worlds/${id}/scenes/main`, { scene: built, base: scene.version }, ada.bearer);
  check("its start scene is built", wrote.status === 200 && wrote.json.scene.blocks.length === 7, wrote.json);

  const inside = (who: Person | null, from = "") => {
    const ws = new WebSocket(`${base.replace(/^http/, "ws")}/worlds/${id}/socket?${who ? `t=${who.visit}&` : ""}${from}`);
    const seen: any[] = [];
    const ready = new Promise<void>((resolve, reject) => { ws.onerror = () => reject(new Error("socket refused")); ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); seen.push(m); if (m.type === "ready") resolve(); }; });
    const send = (m: unknown): void => ws.send(JSON.stringify(m));
    return { ws, seen, ready, send, at: (x: number, y: number, z: number) => send({ type: "here", x, y, z, heading: 0, moving: false }), me: () => seen.find((m) => m.type === "ready")?.id as string };
  };
  const listed = async (q = ""): Promise<OwnLive[]> => (await call("GET", `/worlds?q=${encodeURIComponent(q)}`)).json.worlds as OwnLive[];
  const domesAt = async (viewer?: { x: number; y: number; z: number }, have = ""): Promise<OwnLiveSeen[]> =>
    (await call("GET", `/world/lives?x0=20&x1=26&z0=-34&z1=-28${viewer ? `&x=${viewer.x}&y=${viewer.y}&z=${viewer.z}` : ""}${have ? `&have=${have}` : ""}`)).json.worlds as OwnLiveSeen[];
  // Far from everything else that is live, so its place is the one asked for.
  const FROM = { x: 1500, y: 30, z: -2000 };

  const quiet = inside(ada, `x=${FROM.x}&y=${FROM.y}&z=${FROM.z}`); await quiet.ready; quiet.at(3, 0, 4); await wait(700);
  check("a private world with someone in it is not found from the shared world", !(await listed()).some((w) => w.id === id) && !(await domesAt()).some((w) => w.id === id));
  check("turned public, it is live at once", (await call("PATCH", `/worlds/${id}`, { visibility: "public" }, ada.bearer)).status === 200);
  await wait(500);
  const found = (await listed(`garden ${ada.name}`)).find((w) => w.id === id);
  check("a live public world is listed with whose it is, its kind and how many are inside", found?.people === 1 && found.owner === ada.name && found.kind === "room" && found.width === 60, found);
  check("with nothing asked every live world is listed", (await listed()).some((w) => w.id === id));
  check("it stands where its first visitor came from", found?.x === FROM.x && found?.y === FROM.y && found?.z === FROM.z, found);
  const seenBy = (await call("GET", `/worlds/${id}`)).json as OwnSeen;
  check("the world itself knows where its dome stands, for the way back", seenBy.stands?.x === FROM.x && seenBy.stands?.z === FROM.z, seenBy.stands);

  const far = (await domesAt()).find((w) => w.id === id);
  check("from far it is only what it is", far?.band === "far" && far.mini === null && far.dots.length === 0 && far.name.startsWith("Garden"), far);
  check("a viewer too far off is sent no more", (await domesAt({ x: FROM.x + 400, y: FROM.y, z: FROM.z })).find((w) => w.id === id)?.band === "far");
  const near = (await domesAt({ x: FROM.x + 40, y: FROM.y, z: FROM.z })).find((w) => w.id === id);
  check("near it, its miniature: the blocks in their colours and the screen", near?.band === "near" && near.mini?.blocks.length === 7 && near.mini.blocks.some((b) => b.color === "#ff4fa8") && near.mini.screens.length === 1 && near.miniKey === near.mini.key, near);
  check("and a dot where the person inside is", near?.dots.length === 1 && near.dots[0]![0] === 3 && near.dots[0]![2] === 4, near?.dots);
  check("a page that holds the miniature is not sent it again", (await domesAt({ x: FROM.x + 40, y: FROM.y, z: FROM.z }, near?.miniKey)).find((w) => w.id === id)?.mini === null);

  const second = inside(bo); await second.ready; second.at(-8, 0, 9);
  quiet.at(10, 0, -6); await wait(1300);
  const two = (await domesAt({ x: FROM.x + 40, y: FROM.y, z: FROM.z }, near?.miniKey)).find((w) => w.id === id);
  check("a second person is counted and dotted, and the first is where they moved to", two?.people === 2 && two.dots.length === 2 && two.dots.some((d) => d[0] === 10 && d[2] === -6) && two.dots.some((d) => d[0] === -8 && d[2] === 9), two);
  const guest = inside(null); await guest.ready; guest.at(0, 0, 0); await wait(1200);
  check("a guest inside is not counted and has no dot", (await domesAt({ x: FROM.x + 40, y: FROM.y, z: FROM.z }, near?.miniKey)).find((w) => w.id === id)?.dots.length === 2 && (await listed()).find((w) => w.id === id)?.people === 2);

  const again = await call("PUT", `/worlds/${id}/scenes/main`, { scene: { ...built, blocks: [...built.blocks, { id: "tower", at: [10, 7.5, 10], size: [5, 15, 5], material: { color: "#2dd8ff" } }] }, base: wrote.json.version }, ada.bearer);
  await wait(2600);
  const redrawn = (await domesAt({ x: FROM.x + 40, y: FROM.y, z: FROM.z }, near?.miniKey)).find((w) => w.id === id);
  check("its miniature is made again when the scene is written", again.status === 200 && redrawn?.miniKey !== near?.miniKey && redrawn?.mini?.blocks.length === 8, { key: redrawn?.miniKey, was: near?.miniKey });

  const bridge = { id: "lift", shape: "box", at: [0, 4, 0], size: [12, 1, 5], turn: [0, 0.6, 0], carries: true };
  await call("PUT", `/worlds/${id}/scenes/bridge`, { scene: { ...built, shapes: [bridge] } }, ada.bearer);
  const started = Date.now();
  quiet.send({ type: "own:put", key: "scene", value: { id: "bridge", at: started } });
  quiet.send({ type: "own:put", key: "move:lift", value: { delta: [0, 7, 0], ms: 2000, loop: "pingpong", at: started } });
  await wait(2400);
  const playing = (await domesAt(FROM, redrawn?.miniKey)).find(w => w.id === id);
  check("the outside spectator sees the playing scene, turned bridge and its live movement", playing?.mini?.shapes[0]?.id === "lift" && playing.mini.shapes[0].turn?.[1] === 0.6 && playing.motion?.platforms[0]?.move.at === started && playing.dots.length === 2);
  quiet.send({ type: "own:reset" });
  await wait(2400);
  const reset = (await domesAt(FROM, playing?.miniKey)).find(w => w.id === id);
  check("reset returns the spectator to the start scene", reset?.miniKey === redrawn?.miniKey && !reset?.motion?.platforms.length);
  const moved = { x: FROM.x + 8, y: FROM.y, z: FROM.z };
  check("only the owner places a world", (await call("PATCH", `/worlds/${id}`, { visibility: "public", placement: moved }, bo.bearer)).status === 403);
  await call("PATCH", `/worlds/${id}`, { visibility: "public", placement: moved }, ada.bearer);
  check("Place in Everyone moves the live dome", (await listed()).find(w => w.id === id)?.x === moved.x);
  await call("PATCH", `/worlds/${id}`, { visibility: "public", placement: FROM }, ada.bearer);

  // Sharing inside a world someone built: the circle, the invitation and the game table work inside it.
  quiet.at(0, 0, 0); second.at(20, 0, 0); await wait(300);
  quiet.send({ type: "share:start", kind: "screen", title: "Plans", video: true, audio: false }); await wait(300);
  const origin = second.seen.filter((m) => m.type === "share").at(-1)?.share as Share | undefined;
  second.send({ type: "share:start", kind: "camera", video: true, audio: true }); await wait(200);
  second.send({ type: "join:ask", kind: "camera" }); await wait(200);
  quiet.send({ type: "join:decide", anchor: origin?.id, who: second.me(), yes: true }); await wait(200);
  second.send({ type: "share:start", kind: "camera", video: true, audio: true }); await wait(300);
  check("inside it a share roots its host, and a second sharer asks and joins", origin?.role === "origin" && second.seen.some((m) => m.type === "join:needed") && quiet.seen.some((m) => m.type === "share" && m.share.host === second.me() && m.share.role === "member"));
  second.send({ type: "share:start", kind: "game", thing: k.games[0], video: false, audio: false }); await wait(300);
  const game = k.games[0]!;
  const entry = quiet.seen.filter(m => m.type === "share" && m.share.kind === "game").at(-1)?.share as Share | undefined;
  check("a published game appears over its host inside the built world", entry?.thing?.id === game && entry?.host === second.me() && entry?.seated === 0);
  if (entry) {
    const player = sit(base, game, entry.id, ada.visit);
    check("the private world's game window opens the shared table", await player.open);
    await wait(400);
    check("the private world's overhead game shows its table count", second.seen.some(m => m.type === "share" && m.share.id === entry.id && m.share.seated === 1));
    player.ws.close();
  }

  // A second world, entered from the same spot, stands beside the first and not in it.
  const other = await call("POST", "/worlds", { name: `Pond ${ada.name}`, kind: "board", size: "small" }, bo.bearer);
  const otherId = other.json.world?.id as string;
  await call("PATCH", `/worlds/${otherId}`, { visibility: "public" }, bo.bearer);
  const there = new WebSocket(`${base.replace(/^http/, "ws")}/worlds/${otherId}/socket?t=${bo.visit}&x=${FROM.x}&y=${FROM.y}&z=${FROM.z}`);
  await new Promise((r) => { there.onopen = r; }); await wait(700);
  const pond = (await listed(`pond ${ada.name}`))[0];
  check("a world that comes alive where another stands is put beside it", !!pond && Math.hypot(pond.x - FROM.x, pond.z - FROM.z) >= 39.9, pond);
  there.close();

  second.ws.close(); guest.ws.close(); await wait(700);
  check("one leaves and it is still live with the other", (await listed()).find((w) => w.id === id)?.people === 1);
  quiet.ws.close(); await wait(900);
  check("the last one leaves and it is gone from the shared world", !(await listed()).some((w) => w.id === id || w.id === otherId) && !(await domesAt({ x: FROM.x + 40, y: FROM.y, z: FROM.z })).some((w) => w.id === id) && ((await call("GET", `/worlds/${id}`)).json as OwnSeen).stands === null);
  await call("DELETE", `/worlds/${otherId}`, undefined, bo.bearer);
  console.log(`A world to enter:    ${base}/w/${id}`);
}

export async function tablesAndDomes(k: Kit): Promise<void> {
  await tables(k);
  await domes(k);
}
