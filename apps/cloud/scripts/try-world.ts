// Walks the world end to end against a running worker (`wrangler dev`): things published with topics and pictures,
// where they stand, search that answers with a place, and two people and a guest in the room: seen, heard by
// distance, sharing in a circle. It leaves the things it published, so the world can then be looked at in a browser.
//   node scripts/try-world.ts http://localhost:8811
import { randomBytes } from "node:crypto";
import type { WorldHit, WorldMeta, WorldStream, WorldTell } from "@egg/schema/world";
import { authenticator as standIn } from "./passkey-standin.ts";
import { tablesAndDomes } from "./try-tables-and-domes.ts";

const base = process.argv[2] ?? "http://localhost:8811";
let failed = 0;
const check = (name: string, ok: unknown, detail: unknown = ""): void => {
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${JSON.stringify(detail)?.slice(0, 400)}`}`);
};
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, { method, headers: { origin: base, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  try { return { status: res.status, json: JSON.parse(text) }; } catch { return { status: res.status, json: text }; }
}

/** An account by a passkey that lives in this script, and a linked copy of Egg's session for it. */
async function account(name: string) {
  const key = await standIn(base);
  const options = await call("POST", "/account/register/options", { name });
  const res = await fetch(`${base}/account/register/verify`, { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ response: key.create(options.json) }) });
  const made = (await res.json()) as { account: { id: string; name: string } };
  const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
  const secret = randomBytes(32).toString("hex");
  const link = await call("POST", "/account/link", { secret, port: 4318 });
  const approved = await call("POST", "/account/link/approve", { code: link.json.code }, { cookie });
  const grant = new URL(approved.json.back).searchParams.get("grant");
  const taken = await call("POST", "/account/link/take", { code: link.json.code, secret, grant });
  const bearer = { authorization: `Bearer ${taken.json.token}` };
  const visit = (await call("POST", "/account/visit", {}, bearer)).json.token as string;
  return { name, id: made.account.id, bearer, visit };
}

const COLOURS = ["#ff4fa8", "#2dd8ff", "#ffd84d", "#7ce85b", "#ff9548", "#7ed7ff"];
const pageOf = (title: string, about: string, n: number): string => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
html,body{height:100%;margin:0;font-family:ui-sans-serif,system-ui;background:white;color:#1f2f68}
body{display:grid;place-items:center;background:radial-gradient(60% 60% at 30% 20%,${COLOURS[n % 6]}55,transparent),radial-gradient(50% 60% at 80% 80%,${COLOURS[(n + 2) % 6]}66,transparent),white}
main{text-align:center}h1{font-size:88px;margin:0;letter-spacing:-0.03em}p{font-size:30px;margin:14px 0 0;opacity:.75}
.dot{display:inline-block;width:86px;height:86px;border-radius:50%;margin:0 10px 28px;background:${COLOURS[(n + 4) % 6]}}
</style></head><body><main><div><span class="dot"></span><span class="dot" style="background:${COLOURS[(n + 1) % 6]}"></span><span class="dot" style="background:${COLOURS[(n + 3) % 6]}"></span></div><h1>${title}</h1><p>${about}</p></main></body></html>`;

const SEEDS: { title: string; about: string; topics: string[]; kind?: "document"; together?: boolean }[] = [
  { title: "Chess Club", about: "Play a game with whoever is near", topics: ["games", "chess"], together: true },
  { title: "Four in a Row", about: "Two players, one board", topics: ["games"], together: true },
  { title: "Word Duel", about: "Guess the word before they do", topics: ["games", "words"], together: true },
  { title: "Chess Openings", about: "The first ten moves, explained", topics: ["chess", "games"] },
  { title: "Endgame Trainer", about: "King and pawn, until it is easy", topics: ["chess", "games"] },
  { title: "Sourdough Diary", about: "Forty loaves and what went wrong", topics: ["recipes", "baking"], kind: "document" },
  { title: "Weeknight Pasta", about: "Twelve dinners in twenty minutes", topics: ["recipes"] },
  { title: "The Spice Shelf", about: "What each jar is for", topics: ["recipes", "baking"] },
  { title: "Baking by Weight", about: "Grams, never cups", topics: ["baking", "recipes"], kind: "document" },
  { title: "Trail Map", about: "Every path in the valley", topics: ["hiking", "maps"] },
  { title: "Summit Log", about: "Peaks climbed, weather met", topics: ["hiking"] },
  { title: "Team Board", about: "Draw and plan together", topics: ["planning"], together: true },
  { title: "Launch Plan", about: "What ships, and when", topics: ["planning"], kind: "document" },
  { title: "Pixel Garden", about: "Grow flowers one square at a time", topics: ["art", "games"], together: true },
  { title: "Colour Notes", about: "Palettes that work, and why", topics: ["art"] },
  { title: "Field Recordings", about: "A year of mornings", topics: ["music"] },
  { title: "Synth Patches", about: "Sounds to start from", topics: ["music"] },
  { title: "Reading List", about: "Books worth the shelf", topics: [], kind: "document" },
];

async function seed(owner: Awaited<ReturnType<typeof account>>, tag: string, from: number, to: number): Promise<string[]> {
  const ids: string[] = [];
  for (const [i, s] of SEEDS.slice(from, to).entries()) {
    const n = from + i;
    const put = await call("POST", "/sites", { source: `page:p_seed_${tag}_${n}`, title: s.title, about: s.about, kind: s.kind ?? "site", visibility: "public", together: !!s.together, topics: s.topics }, owner.bearer);
    const id = put.json.site?.id as string;
    const html = pageOf(s.title, s.about, n);
    const file = s.kind === "document" ? "document.html" : "index.html";
    await fetch(`${base}/sites/${id}/files/${file}`, { method: "PUT", headers: { ...owner.bearer, "content-length": String(Buffer.byteLength(html)) }, body: html });
    await call("POST", `/sites/${id}/commit`, { files: [file] }, owner.bearer);
    ids.push(id);
  }
  return ids;
}

/** Pictures of the seeded things, taken the way the daemon takes them. Skipped when there is no Chrome to take them with. */
async function pictures(owner: Awaited<ReturnType<typeof account>>, ids: string[]): Promise<number> {
  let done = 0;
  try {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 0.5 });
    for (const id of ids) {
      const site = (await call("GET", `/sites/${id}`)).json.site;
      await page.goto(`${base}/s/${id}/~/${site.kind === "document" ? "document.html" : ""}`, { waitUntil: "load" });
      const jpeg = await page.screenshot({ type: "jpeg", quality: 82 });
      const up = await fetch(`${base}/sites/${id}/thumb`, { method: "PUT", headers: { ...owner.bearer, "content-type": "image/jpeg", "content-length": String(jpeg.length) }, body: new Uint8Array(jpeg) });
      if (up.ok) done += 1;
    }
    await browser.close();
  } catch (e) {
    console.log(`     (no pictures: ${(e as Error).message.split("\n")[0]})`);
  }
  return done;
}

function enter(token?: string, name?: string) {
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/world/socket${token ? `?t=${token}` : name ? `?n=${encodeURIComponent(name)}` : ""}`);
  const seen: WorldTell[] = [];
  const ready = new Promise<void>((resolve, reject) => {
    ws.onerror = () => reject(new Error("socket refused"));
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)) as WorldTell; seen.push(m); if (m.type === "ready") resolve(); };
  });
  const send = (m: unknown): void => ws.send(JSON.stringify(m));
  const at = (x: number, z = 0): void => send({ type: "here", x, y: 20, z, heading: 0, moving: false });
  const got = <T extends WorldTell["type"]>(type: T): Extract<WorldTell, { type: T }>[] => seen.filter((m): m is Extract<WorldTell, { type: T }> => m.type === type);
  return { ws, seen, ready, send, at, got, id: () => got("ready")[0]?.id ?? "" };
}

const tag = randomBytes(3).toString("hex");
const ada = await account(`ada-${tag}`);
const bo = await account(`bo-${tag}`);
const mine = [...(await seed(ada, tag, 0, 10)), ...(await seed(bo, tag, 10, SEEDS.length))];
check("things are published for everyone with their topics", mine.length === SEEDS.length && mine.every((id) => /^[a-z2-7]{16}$/.test(id)), mine);
const pictured = await pictures(ada, mine.slice(0, 10)) + await pictures(bo, mine.slice(10));
check("someone else may not put a picture on it", (await fetch(`${base}/sites/${mine[0]}/thumb`, { method: "PUT", headers: { ...bo.bearer, "content-type": "image/jpeg", "content-length": "3" }, body: "abc" })).status === 403);
check("a picture must be a picture", (await fetch(`${base}/sites/${mine[0]}/thumb`, { method: "PUT", headers: { ...ada.bearer, "content-type": "text/html", "content-length": "3" }, body: "abc" })).status === 400);

// Where things stand. The world is laid out a few seconds after anything is published.
await wait(4500);
const meta = (await call("GET", "/world/meta")).json as WorldMeta;
check("the world knows what stands in it", meta.things >= SEEDS.length && meta.pillars >= 4 && meta.tags >= 8, meta);
const stream = (await call("GET", "/world/stream?x0=-6&x1=6&z0=-6&z1=6")).json as WorldStream;
check("the middle of the world is sent by cell", stream.pillars.length >= 1 && stream.tags.length >= 1 && stream.things.every((t) => t.tier !== "hidden"), { p: stream.pillars.length, t: stream.tags.length });
const all = (await call("GET", "/world/stream?x0=-8&x1=8&z0=-8&z1=8")).json as WorldStream;
// Baking and recipes share three things of the four and three they are on, more than chance would give.
const baking = all.tags.find((t) => t.id === "baking");
const recipes = all.tags.find((t) => t.id === "recipes");
check("topics often on the same thing stand round one pillar", !!baking && !!recipes && baking.pillar === recipes.pillar && all.pillars.find((p) => p.id === baking.pillar)?.tagCount === 2, { baking, recipes });
check("a thing with no topics still stands somewhere", (await call("GET", "/world/search?q=reading list")).json.hits[0]?.place?.tag === "writing");
const hits = (await call("GET", "/world/search?q=sourdough")).json.hits as WorldHit[];
check("search answers with a place", hits[0]?.title === "Sourdough Diary" && typeof hits[0]?.place?.x === "number" && hits[0]?.place?.main === true, hits[0]);
check("a thing is found by its topic", ((await call("GET", "/world/search?q=hiking")).json.hits as WorldHit[]).length >= 2);
if (pictured) {
  const stamp = hits[0]!.thumb;
  const thumb = await fetch(`${base}/s/${hits[0]!.id}/thumb?v=${stamp}`);
  check("its picture is served, and kept by its stamp", !!stamp && thumb.status === 200 && thumb.headers.get("content-type") === "image/jpeg" && /immutable/.test(thumb.headers.get("cache-control") ?? ""), { stamp, status: thumb.status });
}
check("one person's public things are listed for them", (await call("GET", `/sites?owner=${bo.name}`)).json.sites.length === SEEDS.length - 10);
const page = await fetch(`${base}/world`);
check("the world's page runs only the network's scripts and may use the camera", /default-src 'self'/.test(page.headers.get("content-security-policy") ?? "") && /camera=\(self\)/.test(page.headers.get("permissions-policy") ?? "") && (await page.text()).includes("/_egg/world.js"));

// The room.
const a = enter(ada.visit);
const b = enter(bo.visit);
const g = enter(undefined, "Pip Walker");
await Promise.all([a.ready, b.ready, g.ready]);
check("signed in, you are someone; otherwise a guest, under their own name", a.got("ready")[0]?.me?.name === ada.name && g.got("ready")[0]?.guest === true && g.got("ready")[0]?.name === "Pip Walker");
a.at(0); await wait(150); b.at(60); g.at(10); await wait(400);
check("a newcomer is told who is here", b.got("people")[0]?.people.some((p) => p.id === a.id()));
check("the others are told of the newcomer", a.got("person").some((m) => m.person.id === b.id() && m.person.x === 60));
// Others may be in the world while this runs: the guest must see these two, whoever else is there.
check("a guest sees people and is seen, marked as a guest", [a.id(), b.id()].every((id) => g.got("people")[0]?.people.some((p) => p.id === id)) && a.seen.some((m) => m.type === "person" && m.person.id === g.id() && m.person.name === "Pip Walker" && m.person.guest === true));
a.send({ type: "say", text: "hello there" }); await wait(300);
check("words are read nearby, by a guest too", b.got("said")[0]?.text === "hello there" && b.got("said")[0]?.full === true && g.got("said")[0]?.full === true && a.got("said")[0]?.who === a.id());
b.at(900); await wait(250); a.send({ type: "say", text: ":heart:" }); await wait(300);
check("from far off only that someone spoke", b.got("said")[1]?.full === false && b.got("said")[1]?.text === "");
g.send({ type: "say", text: "hi" }); await wait(200);
check("a guest may not talk", g.got("refused").length === 1 && a.got("said").length === 2);
g.send({ type: "say", text: ":clap:" }); await wait(300);
check("a guest may cheer", a.got("said").length === 3 && a.got("said")[2]?.who === g.id() && a.got("said")[2]?.text === ":clap:");
b.at(40); await wait(250);
a.send({ type: "share:start", kind: "screen", title: "Demo", video: true, audio: false }); await wait(400);
const share = b.got("share").at(-1)?.share;
check("a share is seen by everyone and watched by those in its circle", share?.role === "origin" && share?.title === "Demo" && b.got("watch").some((w) => w.on) && a.got("audience").some((m) => m.add.includes(b.id())), share);
a.send({ type: "rtc", to: b.id(), share: share?.id, data: { sdp: "offer" } }); await wait(200);
check("its host and its audience are introduced", b.got("rtc")[0]?.from === a.id());
b.send({ type: "share:start", kind: "camera", video: true, audio: true }); await wait(200);
check("a second sharer in the circle must ask", b.got("join:needed").length === 1);
b.send({ type: "join:ask", kind: "camera" }); await wait(200);
a.send({ type: "join:decide", anchor: share?.id, who: b.id(), yes: true }); await wait(200);
b.send({ type: "share:start", kind: "camera", video: true, audio: true }); await wait(300);
check("and joins when the host says yes", a.got("share").some((m) => m.share.host === b.id() && m.share.role === "member"));
b.send({ type: "share:start", kind: "game", thing: mine[0], video: false, audio: false }); await wait(200);
a.send({ type: "opened", thing: mine[3] });
const second = enter(ada.visit); await second.ready; await wait(300);
check("the same person in a second window takes the place of the first", a.ws.readyState !== WebSocket.OPEN && b.got("share:end").some((m) => m.host === a.id()));
for (const s of [b, g, second]) s.ws.close();
await wait(300);

// Tables of games, and worlds people build as the shared world shows them.
await tablesAndDomes({ base, check, wait, call, enter, ada, bo, games: mine });

console.log(failed ? `\n${failed} failed` : "\nall ok");
console.log(`\nThe world:           ${base}/world\nAs ${ada.name}:  ${base}/world#t=${ada.visit}\nAs ${bo.name}:   ${base}/world#t=${bo.visit}`);
process.exit(failed ? 1 : 0);
