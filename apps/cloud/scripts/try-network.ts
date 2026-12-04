// Walks the network end to end against a running worker (`wrangler dev`): an account by passkey with a stand-in
// authenticator, linking a copy of Egg, publishing, the public list, and two people in one room.
//   node scripts/try-network.ts http://localhost:8799
import { randomBytes } from "node:crypto";
import * as Y from "yjs";
import { authenticator as standIn } from "./passkey-standin.ts";

const base = process.argv[2] ?? "http://localhost:8799";
const b64url = (b: Uint8Array | ArrayBuffer): string => Buffer.from(b as ArrayBuffer).toString("base64url");
let failed = 0;
const check = (name: string, ok: unknown, detail: unknown = ""): void => {
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${JSON.stringify(detail)}`}`);
};

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: any; headers: Headers }> {
  const res = await fetch(base + path, { method, headers: { origin: base, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const text = await res.text();
  let json: unknown = text;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, headers: res.headers };
}

const cookieOf = (headers: Headers): string => (headers.get("set-cookie") ?? "").split(";")[0]!;

async function account(name: string) {
  const key = await standIn(base);
  const options = await call("POST", "/account/register/options", { name });
  check(`${name}: asked to make a passkey that must verify the person`, options.status === 200 && options.json.authenticatorSelection?.userVerification === "required", options.json);
  const made = await call("POST", "/account/register/verify", { response: key.create(options.json) });
  check(`${name}: account made`, made.status === 200 && made.json.account?.name === name, made.json);
  const cookie = cookieOf(made.headers);
  check(`${name}: the session cookie is kept from scripts`, /HttpOnly/i.test(made.headers.get("set-cookie") ?? "") && /SameSite=Lax/i.test(made.headers.get("set-cookie") ?? ""));
  // Linking a copy of Egg: secret here, code in the address, grant back through 127.0.0.1.
  const secret = randomBytes(32).toString("hex");
  const link = await call("POST", "/account/link", { secret, port: 4318 });
  const approved = await call("POST", "/account/link/approve", { code: link.json.code }, { cookie });
  const back = new URL(approved.json.back ?? "http://x/");
  check(`${name}: saying yes goes back to this computer only`, back.hostname === "127.0.0.1" && back.port === "4318", approved.json);
  const taken = await call("POST", "/account/link/take", { code: link.json.code, secret, grant: back.searchParams.get("grant") });
  check(`${name}: Opal is linked`, taken.status === 200 && typeof taken.json.token === "string", taken.json);
  check(`${name}: a link is used once`, (await call("POST", "/account/link/take", { code: link.json.code, secret, grant: back.searchParams.get("grant") })).status === 410);
  return { name, key, cookie, id: made.json.account.id as string, token: taken.json.token as string, bearer: { authorization: `Bearer ${taken.json.token}` } };
}

function join(site: string, token?: string) {
  const doc = new Y.Doc();
  const ws = new WebSocket(`${base.replace(/^http/, "ws")}/s/${site}/room${token ? `?t=${token}` : ""}`);
  ws.binaryType = "arraybuffer";
  const seen: any[] = [];
  let hello: any = null;
  const ready = new Promise<void>((resolve, reject) => {
    ws.onerror = () => reject(new Error("socket refused"));
    ws.onmessage = (e) => {
      if (typeof e.data !== "string") { const d = new Uint8Array(e.data as ArrayBuffer); if (d[0] === 0) Y.applyUpdate(doc, d.subarray(1), "remote"); return; }
      const m = JSON.parse(e.data);
      seen.push(m);
      if (m.type === "hello") hello = m;
      if (m.type === "synced") resolve();
    };
  });
  doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin !== "remote") ws.send(Buffer.concat([Buffer.from([0]), u])); });
  return { doc, ws, seen, ready, hello: () => hello, state: doc.getMap<unknown>("state") };
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const tag = randomBytes(3).toString("hex");
const ada = await account(`ada-${tag}`);
const bo = await account(`bo-${tag}`);

check("a name is taken once", (await call("POST", "/account/register/options", { name: ada.name })).status === 409);
check("a bad name is refused", (await call("POST", "/account/register/options", { name: "A B" })).status === 400);
check("another site may not ask for a passkey here", (await call("POST", "/account/login/options", {}, { origin: "https://evil.example" })).status === 403);

const login = await call("POST", "/account/login/options", {});
const inAgain = await call("POST", "/account/login/verify", { response: await ada.key.get(login.json, b64url(Buffer.from(ada.id))) });
check("signing in with the passkey", inAgain.status === 200 && inAgain.json.account?.name === ada.name, inAgain.json);
const replay = await call("POST", "/account/login/verify", { response: await ada.key.get(login.json, b64url(Buffer.from(ada.id))) });
check("a challenge is used once", replay.status === 400);
const noUv = await call("POST", "/account/login/options", {});
check("a passkey that did not verify the person is refused", (await call("POST", "/account/login/verify", { response: await ada.key.get(noUv.json, b64url(Buffer.from(ada.id)), 0x01) })).status === 400);
const stranger = await standIn(base);
const l2 = await call("POST", "/account/login/options", {});
check("an unknown passkey is refused", (await call("POST", "/account/login/verify", { response: await stranger.get(l2.json, "x") })).status === 400);
check("a made-up session is nobody", (await call("GET", "/account/me", undefined, { authorization: "Bearer v1.e30.AAAA" })).json.account === null);

// Publishing.
check("publishing needs an account", (await call("POST", "/sites", { source: "page:p_x", title: "X" })).status === 401);
const put = await call("POST", "/sites", { source: "page:p_board", title: `Whiteboard ${tag}`, about: "Draw together", kind: "site", visibility: "private", together: true, data: { menu: { kind: "rows", rows: [] } } }, ada.bearer);
const site = put.json.site?.id as string;
check("published at an address", put.status === 200 && /^[a-z2-7]{16}$/.test(site), put.json);
const html = "<!doctype html><html><head><title>Board</title></head><body><h1>Board</h1></body></html>";
const up = await fetch(`${base}/sites/${site}/files/index.html`, { method: "PUT", headers: { ...ada.bearer, "content-length": String(Buffer.byteLength(html)) }, body: html });
check("a file goes up", up.status === 200, await up.text());
await fetch(`${base}/sites/${site}/files/old.css`, { method: "PUT", headers: ada.bearer, body: "body{}" });
const committed = await call("POST", `/sites/${site}/commit`, { files: ["index.html"] }, ada.bearer);
check("files no longer there are dropped", committed.json.files === 1, committed.json);
check("someone else cannot put a file", (await fetch(`${base}/sites/${site}/files/index.html`, { method: "PUT", headers: bo.bearer, body: "x" })).status === 403);
check("someone else cannot change it", (await call("PATCH", `/sites/${site}`, { visibility: "public" }, bo.bearer)).status === 403);
check("a path cannot climb out", [400, 404].includes((await fetch(`${base}/sites/${site}/files/..%2F..%2Fh%2Fx`, { method: "PUT", headers: ada.bearer, body: "x" })).status));

const served = await fetch(`${base}/s/${site}/~/`);
const page = await served.text();
check("the site is served sandboxed, with the bridge", /^sandbox /.test(served.headers.get("content-security-policy") ?? "") && page.includes("window.egg=egg") && !/allow-same-origin/.test(served.headers.get("content-security-policy") ?? ""));
check("the dropped file is gone", (await fetch(`${base}/s/${site}/~/old.css`)).status === 404);
const framed = await fetch(`${base}/s/${site}`);
check("the frame page runs only the network's scripts", /default-src 'self'/.test(framed.headers.get("content-security-policy") ?? "") && (await framed.text()).includes("/_egg/frame.js"));
check("anyone with the address can see a private thing", (await call("GET", `/sites/${site}`)).json.role === "view");

// The public list.
check("a private thing is not listed", !(await call("GET", `/sites?q=whiteboard ${tag}`)).json.sites.length);
await call("PATCH", `/sites/${site}`, { visibility: "public" }, ada.bearer);
const found = await call("GET", `/sites?q=whiteb ${tag}`);
check("a public thing is found by the start of a word", found.json.sites[0]?.id === site && found.json.sites[0]?.owner === ada.name, found.json);
check("and by its owner", (await call("GET", `/sites?q=${ada.name}`)).json.sites.some((s: any) => s.id === site));
const again = await call("POST", "/sites", { source: "page:p_board", title: `Whiteboard ${tag} two`, kind: "site", visibility: "public", together: true }, ada.bearer);
check("publishing again keeps the address", again.json.site?.id === site && again.json.site?.version === 2, again.json);
check("mine lists it", (await call("GET", "/sites/mine", undefined, ada.bearer)).json.sites.some((s: any) => s.id === site));
const newer = await call("POST", "/sites", { source: "file:f_board", title: `Whiteboard ${tag} two`, kind: "site", visibility: "public", together: true, replaces: site }, ada.bearer);
check("a new version from another source keeps the address", newer.json.site?.id === site && newer.json.site?.source === "file:f_board", newer.json);
check("and is one thing, not two", (await call("GET", "/sites/mine", undefined, ada.bearer)).json.sites.filter((s: any) => s.title === `Whiteboard ${tag} two`).length === 1);
check("someone else's cannot be replaced", (await call("POST", "/sites", { source: "page:p_x", title: "X", replaces: site }, bo.bearer)).json.site?.id !== site);
await call("POST", "/sites", { source: "page:p_board", title: `Whiteboard ${tag} two`, kind: "site", visibility: "public", together: true, replaces: site }, ada.bearer);

// Together.
const visit = (await call("POST", "/account/visit", {}, ada.bearer)).json.token as string;
check("a full session is not taken from an address", (await call("GET", `/account/me?t=${ada.token}`)).json.account === null);
const a = join(site, visit);
await a.ready;
check("the owner is in the room as owner", a.hello()?.role === "owner" && a.hello()?.me?.name === ada.name, a.hello());
a.state.set("stroke:1", { points: [1, 2, 3] });
await wait(300);
const guest = join(site);
await guest.ready;
check("a newcomer gets the state, and views", guest.hello()?.role === "view" && (guest.state.get("stroke:1") as any)?.points?.length === 3, guest.hello());
guest.state.set("stroke:evil", 1);
a.ws.send(JSON.stringify({ type: "event", from: "", name: "ping", data: 7 }));
await wait(300);
check("a viewer's change goes nowhere", a.state.get("stroke:evil") === undefined);
check("an event reaches the others", guest.seen.some((m) => m.type === "event" && m.name === "ping" && m.data === 7));
check("naming an editor who does not exist is refused", (await call("PATCH", `/sites/${site}`, { edit: "people", editors: ["nobody-here"] }, ada.bearer)).status === 400);
await call("PATCH", `/sites/${site}`, { edit: "people", editors: [bo.name] }, ada.bearer);
await wait(200);
check("changing who edits sends everyone back in", a.ws.readyState !== WebSocket.OPEN);
const boVisit = (await call("POST", "/account/visit", {}, bo.bearer)).json.token as string;
const b = join(site, boVisit);
await b.ready;
b.state.set("stroke:2", "bo");
await wait(300);
const late = join(site);
await late.ready;
check("a named editor writes", b.hello()?.role === "edit" && late.state.get("stroke:2") === "bo" && late.state.get("stroke:evil") === undefined, b.hello());
b.ws.send(JSON.stringify({ type: "mine", id: "1", op: "set", key: "best", value: 9 }));
b.ws.send(JSON.stringify({ type: "mine", id: "2", op: "get", key: "best" }));
late.ws.send(JSON.stringify({ type: "mine", id: "3", op: "get", key: "best" }));
await wait(300);
check("a visitor's own store is theirs", b.seen.some((m) => m.id === "2" && m.value === 9) && late.seen.some((m) => m.id === "3" && m.value === null));

// Ending sessions, and unpublishing.
await call("POST", "/account/sign-out", { everywhere: true }, { cookie: bo.cookie });
check("signing out everywhere ends the linked session too", (await call("GET", "/sites/mine", undefined, bo.bearer)).status === 401);
await call("PATCH", `/sites/${site}`, { visibility: "private" }, ada.bearer);
check("turned private, it leaves the list at once", !(await call("GET", `/sites?q=${tag}`)).json.sites.length);
check("unpublished", (await call("DELETE", `/sites/${site}`, undefined, ada.bearer)).status === 200);
check("its address is empty", (await fetch(`${base}/s/${site}/~/`)).status === 404 && (await call("GET", `/sites/${site}`)).status === 404);
for (const r of [guest, b, late]) r.ws.close();
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
