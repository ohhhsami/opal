import "./appearance.ts";
// The frame round a published thing. It holds the visitor's session, the room and the bridge; the site itself
// runs in a sandboxed frame with no address of its own, and reaches all of that only through window.egg.
import type { RoomHello, SiteSeen } from "@egg/schema";
import { attend, joinRoom, type Room } from "./room.ts";

const id = (JSON.parse(document.getElementById("egg")!.textContent ?? "{}") as { site: string }).site;
const root = document.getElementById("frame")!;

// Opened inside Egg, the session comes in the address, after the #, and is taken out of it at once.
const hash = new URLSearchParams(location.hash.slice(1));
const token = hash.get("t");
const inEgg = hash.has("egg");
// A table of this thing's own, named after the #: a game shared in the world is opened at the table of that share.
const table = /^[A-Za-z0-9_-]{8,40}$/.test(hash.get("room") ?? "") ? hash.get("room")! : "";
if (token) history.replaceState(null, "", location.pathname + location.search + (table ? `#room=${table}` : ""));
// Inside Egg the top right belongs to what is waiting for the owner, so the corner moves left.
if (inEgg) root.dataset.inEgg = "";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, text = ""): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
};
const initials = (name: string): string => name.slice(0, 2).toUpperCase();
/** Signing in is the network's own page. Inside Egg it is Egg that signs in, so the frame asks Egg and Egg opens this again. */
const toSignIn = (): void => {
  if (inEgg) parent.postMessage({ type: "egg:sign-in" }, "*");
  else location.href = `/account?next=${encodeURIComponent(location.pathname)}`;
};

type PeerState = { user?: { name: string; color: string }; cursor?: { x: number; y: number } | null };

async function start(): Promise<void> {
  const preview = new URLSearchParams(location.search).get("candidate");
  const seen = await fetch(`/sites/${id}${preview ? "?candidate=" + encodeURIComponent(preview) : "?room=" + encodeURIComponent(table)}`, token ? { headers: { authorization: `Bearer ${token}` } } : {}).then((r) => (r.ok ? (r.json() as Promise<SiteSeen>) : null));
  if (!seen) return void root.append(card("Nothing here"));
  const { site, me } = seen;
  if (site.login === "egg" && !me) return void root.append(card(site.title, "Sign in", toSignIn));

  const base = site.revision ? `/s/${id}/r/${site.revision}/` : `/s/${id}/~/`;
  const live = !preview && (site.together || site.login === "egg");
  const bar = el("div", { class: "bar" });
  const faces = el("div", { class: "faces" });
  const share = el("button", { class: "icon", "aria-label": "Copy the address", title: "Copy the address" });
  share.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18"><path fill="currentColor" d="M8 6a1 1 0 0 1 0 2H7a2 2 0 1 0 0 4h1a1 1 0 1 1 0 2H7a4 4 0 0 1 0-8h1Zm5 0a4 4 0 0 1 0 8h-1a1 1 0 1 1 0-2h1a2 2 0 1 0 0-4h-1a1 1 0 1 1 0-2h1Zm-6 3h6a1 1 0 1 1 0 2H7a1 1 0 1 1 0-2Z"/></svg>';
  const address = location.origin + location.pathname + (table ? `#room=${table}` : "");
  const manual = el("input", { readonly: "", "aria-label": "Address to copy", value: address });
  let feedback: ReturnType<typeof setTimeout>;
  share.onclick = async () => {
    clearTimeout(feedback);
    delete share.dataset.done;
    share.disabled = true;
    try {
      await navigator.clipboard.writeText(address);
      manual.remove();
      share.dataset.done = "";
      feedback = setTimeout(() => delete share.dataset.done, 1200);
    } catch {
      bar.prepend(manual);
      manual.select();
      manual.focus();
    } finally {
      share.disabled = false;
    }
  };
  bar.append(faces);
  // Someone who may edit once signed in is shown the way in. Nobody else is asked.
  if (!me && site.together && (site.edit === "people" || site.edit === "signed-in")) {
    const enter = el("button", { class: "quiet enter" }, "Sign in");
    enter.onclick = toSignIn;
    bar.append(enter);
  }
  if (!inEgg) bar.append(share);
  root.append(bar);

  let hello: RoomHello | null = null;
  const name = me?.name ?? "Guest";
  let game = false;
  const cells = new Map<string, unknown>();
  const room: Room | null = live ? joinRoom(id, token, {
    hello: (h) => {
      hello = h;
      room!.awareness.setLocalStateField("user", { name, color: h.color });
      greet();
    },
    game: (set, removed) => {
      game = true;
      for (const key of removed) cells.delete(key);
      for (const [key, value] of Object.entries(set)) cells.set(key, value);
      post({ type: "egg:state", set, removed });
    },
    synced: () => synced(),
    event: (from, eventName, data) => post({ type: "egg:event", from, name: eventName, data }),
    gone: () => { root.replaceChildren(card("Nothing here")); },
  }, table, site.revision) : null;

  if (!room && !preview) attend(id, token, table);

  // A document that is written together is an editor. Anything else is the site's own files in a sandboxed frame.
  let view: HTMLIFrameElement | null = null;
  let synced = (): void => {};
  let greet = (): void => {};
  let post = (_message: unknown): void => {};
  const cursors = el("div", { class: "cursors" });
  let scroll = { x: 0, y: 0 };

  if (site.kind === "document" && site.together && room) {
    const page = el("div", { class: "paper" });
    const sheet = el("article", { class: "sheet" });
    page.append(el("h1", { class: "doc-title" }, site.title), sheet);
    root.append(page);
    let opened = false;
    synced = () => {
      if (opened) return;
      opened = true;
      void import("./doc.ts").then(async ({ openDocument, seedDocument, showPublished }) => {
        const live = () => {
          const editor = openDocument(sheet, room, { name, color: hello?.color ?? "#4d6bfa" }, hello?.role !== "view");
          greet = () => editor.setEditable(hello?.role !== "view");
          return editor;
        };
        if (hello?.seed) return seedDocument(live(), room, base + "document.html");
        if (hello?.role !== "view" || room.doc.store.clients.size > 0) return void live();
        // Nobody who may write has opened it yet: the published text until they do.
        let shown: { close(): void } | null = null;
        let written = false;
        room.doc.once("update", () => { written = true; shown?.close(); live(); });
        const preview = await showPublished(sheet, base + "document.html");
        if (written) preview.close(); else shown = preview;
      });
    };
  } else {
    // The sandbox is on the files themselves (their Content-Security-Policy), so it holds however they are opened.
    view = el("iframe", { class: "site", allow: "fullscreen; clipboard-write", referrerpolicy: "no-referrer", title: site.title, src: base + (site.kind === "document" ? "document.html" : "index.html") });
    root.append(view, cursors);
    post = (message) => view!.contentWindow?.postMessage(message, "*");
    const state = room?.doc.getMap<unknown>("state");
    const helloToSite = (): void => post({ type: "egg:hello", user: me, role: room ? (hello?.role ?? "view") : seen.role, peer: hello?.peer ?? "" });
    greet = helloToSite;
    state?.observe((event, transaction) => {
      if (transaction.origin === "site") return;
      const set: Record<string, unknown> = {};
      const removed: string[] = [];
      event.keysChanged.forEach((key) => (state.has(key) ? (set[key] = state.get(key)) : removed.push(key)));
      post({ type: "egg:state", set, removed });
    });
    addEventListener("message", (e) => {
      if (e.source !== view!.contentWindow || !e.data || typeof e.data !== "object") return;
      const m = e.data as { type: string; id?: string; key?: string; before?: unknown; value?: unknown; name?: string; data?: unknown; changes?: Extract<import("@egg/schema").RoomText,{type:"move"}>["changes"]; op?: "get" | "set"; x?: number; y?: number };
      if (m.type === "egg:ready") {
        post({ type: "egg:data", data: seen.data ?? {} });
        helloToSite();
        if (state) post({ type: "egg:state", set: Object.fromEntries(game ? cells : state.entries()), removed: [] });
        peersChanged();
      } else if (m.type === "egg:ops") post({ type: "egg:result", id: m.id, ok: false, error: "Not on a published site" });
      else if (m.type === "egg:signin") toSignIn();
      else if (m.type === "egg:move" && room && Array.isArray(m.changes)) {
        void room.move(m.changes).then(ok => post({ type: "egg:result", id: m.id, ok: true, result: ok }));
      } else if (m.type === "egg:state" && state && hello && hello.role !== "view" && typeof m.key === "string") {
        if (game) {
          const key = m.key;
          void room!.move([{ key, before: m.before, after: m.value }]).then(ok => {
            if (!ok) post({ type: "egg:state", set: cells.has(key) ? { [key]: cells.get(key) } : {}, removed: cells.has(key) ? [] : [key] });
          });
        } else room!.doc.transact(() => (m.value === undefined ? state.delete(m.key!) : state.set(m.key!, m.value)), "site");
      } else if (m.type === "egg:send" && room) room.send({ type: "event", from: "", name: String(m.name ?? ""), data: m.data });
      else if (m.type === "egg:mine" && preview) {
        void fetch(`/s/${id}/candidate-store/${encodeURIComponent(preview)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: m.op, key: m.key, value: m.value }) })
          .then(async r => post({ type: "egg:result", id: m.id, ok: r.ok, result: r.ok ? await r.json() : null }));
      } else if (m.type === "egg:mine") void (room ? room.mine(m.op ?? "get", String(m.key ?? ""), m.value) : Promise.resolve(null)).then((value) => post({ type: "egg:result", id: m.id, ok: true, result: value }));
      else if (m.type === "egg:cursor" && site.together) room?.awareness.setLocalStateField("cursor", typeof m.x === "number" ? { x: m.x, y: m.y } : null);
      else if (m.type === "egg:scroll") { scroll = { x: m.x ?? 0, y: m.y ?? 0 }; peersChanged(); }
    });
  }

  const marks = new Map<number, HTMLElement>();
  function peersChanged(): void {
    if (!room) return;
    const states = [...(room.awareness.getStates() as Map<number, PeerState>).entries()].filter(([, s]) => s.user);
    faces.replaceChildren(...states.slice(0, 6).map(([, s]) => {
      const face = el("span", { class: "face", title: s.user!.name }, initials(s.user!.name));
      face.style.setProperty("--c", s.user!.color);
      return face;
    }));
    if (states.length > 6) faces.append(el("span", { class: "face more" }, `+${states.length - 6}`));
    const others = states.filter(([client]) => client !== room.doc.clientID);
    post({ type: "egg:peers", peers: others.map(([client, s]) => ({ id: String(client), name: s.user!.name, color: s.user!.color, cursor: s.cursor ?? null })) });
    if (!view || !site.together) return;
    for (const [client, mark] of marks) if (!others.some(([c, s]) => c === client && s.cursor)) { mark.remove(); marks.delete(client); }
    for (const [client, s] of others) {
      if (!s.cursor) continue;
      let mark = marks.get(client);
      if (!mark) {
        mark = el("div", { class: "cursor" });
        mark.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16"><path fill="currentColor" stroke="white" stroke-width="1" d="M2 1.5 13.5 7 8.4 8.6 6.6 13.8Z"/></svg>';
        mark.append(el("span", {}, s.user!.name));
        cursors.append(mark);
        marks.set(client, mark);
      }
      mark.style.setProperty("--c", s.user!.color);
      mark.style.translate = `${s.cursor.x - scroll.x}px ${s.cursor.y - scroll.y}px`;
    }
  }
  room?.awareness.on("change", peersChanged);
}

function card(title: string, action?: string, go?: () => void): HTMLElement {
  const main = el("main", { class: "card" });
  main.append(el("h1", {}, title));
  if (action && go) {
    const button = el("button", { class: "go" }, action);
    button.onclick = go;
    main.append(button);
  }
  return main;
}

void start();
