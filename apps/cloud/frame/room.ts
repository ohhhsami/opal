// The frame's end of a room: one socket, a Yjs document and who is here. See ROOM_* in @egg/schema.
import { ROOM_AWARENESS, ROOM_UPDATE, type RoomHello, type RoomText } from "@egg/schema";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";

export type Room = {
  move: (changes: Extract<RoomText,{type:"move"}>["changes"]) => Promise<boolean>;
  doc: Y.Doc;
  awareness: Awareness;
  hello: () => RoomHello | null;
  send: (text: RoomText) => void;
  /** Writes made inside `fn` leave as one update, whatever the role: the published text going into an empty document. */
  seed: (fn: () => void) => void;
  mine: (op: "get" | "set", key: string, value?: unknown) => Promise<unknown>;
};
export type RoomEvents = { game?: (cells: Record<string, unknown>, removed: string[]) => void; hello: (hello: RoomHello) => void; synced: () => void; event: (from: string, name: string, data: unknown) => void; gone: () => void };

const frame = (kind: number, data: Uint8Array): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(data.length + 1);
  out[0] = kind;
  out.set(data, 1);
  return out;
};

/** `table`: a table of the thing's own, opened for a game shared in the world. Its state and who is here are that table's alone. */
function roomUrl(site: string, token: string | null, table: string): string {
  const query = new URLSearchParams({ ...(token ? { t: token } : {}), ...(table ? { room: table } : {}) }).toString();
  return `${location.origin.replace(/^http/, "ws")}/s/${site}/room${query ? `?${query}` : ""}`;
}
const hereNow = (): string => JSON.stringify({ type: "here", on: !document.hidden } satisfies RoomText);

/**
 * A thing nobody is in together still says it is open: one quiet socket and nothing on it, so its owner can see how
 * many people are here. It says when its page is put behind another, and when it is back.
 */
export function attend(site: string, token: string | null, table = ""): void {
  let socket: WebSocket | null = null;
  let tries = 0;
  const open = (): boolean => socket?.readyState === WebSocket.OPEN;
  const connect = (): void => {
    const ws = new WebSocket(roomUrl(site, token, table));
    socket = ws;
    ws.onopen = () => { tries = 0; if (document.hidden) ws.send(hereNow()); };
    ws.onclose = (e) => {
      if (socket !== ws || e.code === 4004) return;
      tries += 1;
      setTimeout(connect, Math.min(60000, 1000 * 2 ** Math.min(tries, 6)));
    };
  };
  connect();
  setInterval(() => { if (open()) socket!.send("ping"); }, 25000);
  addEventListener("visibilitychange", () => { if (open()) socket!.send(hereNow()); });
}

export function joinRoom(site: string, token: string | null, on: RoomEvents, table = "", revision?: string): Room {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  let socket: WebSocket | null = null;
  let hello: RoomHello | null = null;
  let game = false;
  let cursor = 0;
  let keys = new Set<string>();
  const player = crypto.randomUUID();
  type Move = Extract<RoomText,{type:"move"}>;
  const moves = new Map<string, { move: Move; resolve: (ok: boolean) => void }>();
  let seeding: Uint8Array[] | null = null;
  let tries = 0;
  let n = 0;
  const asked = new Map<string, (value: unknown) => void>();
  const open = (): boolean => socket?.readyState === WebSocket.OPEN;
  const mayWrite = (): boolean => !!hello && hello.role !== "view";

  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === "remote") return;
    if (seeding) seeding.push(update);
    else if (open() && mayWrite()) socket!.send(frame(ROOM_UPDATE, update));
  });
  awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin === "remote" || !open()) return;
    socket!.send(frame(ROOM_AWARENESS, encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed])));
  });
  const tellAll = (): void => {
    if (open() && awareness.getLocalState()) socket!.send(frame(ROOM_AWARENESS, encodeAwarenessUpdate(awareness, [doc.clientID])));
  };

  const connect = (): void => {
    const url = new URL(roomUrl(site, token, table));
    if (revision) { url.searchParams.set("revision", revision); url.searchParams.set("player", player); }
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    socket = ws;
    ws.onmessage = (e) => {
      if (typeof e.data !== "string") {
        const data = new Uint8Array(e.data as ArrayBuffer);
        if (data[0] === ROOM_UPDATE) Y.applyUpdate(doc, data.subarray(1), "remote");
        else if (data[0] === ROOM_AWARENESS) applyAwarenessUpdate(awareness, data.subarray(1), "remote");
        return;
      }
      if (e.data === "pong") return;
      const text = JSON.parse(e.data) as RoomText;
      if (text.type === "hello") {
        const again = hello !== null;
        hello = text;
        tries = 0;
        ws.send(JSON.stringify({ type: "clients", clients: [doc.clientID] } satisfies RoomText));
        if (document.hidden) ws.send(hereNow());
        // Coming back after a drop: what was written meanwhile is sent whole. Applying it twice changes nothing.
        if (again && !game && mayWrite()) ws.send(frame(ROOM_UPDATE, Y.encodeStateAsUpdate(doc)));
        on.hello(text);
        tellAll();
      } else if (text.type === "game") {
        game = true;
        cursor = text.seq;
        const removed = [...keys].filter(key => !Object.hasOwn(text.cells, key));
        keys = new Set(Object.keys(text.cells));
        on.game?.(text.cells, removed);
        for (const {move} of moves.values()) ws.send(JSON.stringify(move));
      } else if (text.type === "moved") {
        if (text.ack) { moves.get(text.id)?.resolve(text.accepted); moves.delete(text.id); }
        if (text.accepted && text.seq > cursor) {
          cursor = text.seq;
          const set = Object.create(null) as Record<string, unknown>;
          const removed: string[] = [];
          for (const c of text.changes) {
            if (c.after === undefined) { keys.delete(c.key); removed.push(c.key); }
            else { keys.add(c.key); set[c.key] = c.after; }
          }
          on.game?.(set, removed);
        }
      } else if (text.type === "synced") on.synced();
      else if (text.type === "event") on.event(text.from, text.name, text.data);
      else if (text.type === "left") removeAwarenessStates(awareness, text.clients, "remote");
      else if (text.type === "clients") tellAll();
      else if (text.type === "mine:result") { asked.get(text.id)?.(text.value); asked.delete(text.id); }
    };
    ws.onclose = (e) => {
      if (socket !== ws) return;
      removeAwarenessStates(awareness, [...awareness.getStates().keys()].filter((c) => c !== doc.clientID), "remote");
      if (e.code === 4004) return on.gone();
      tries += 1;
      setTimeout(connect, e.code === 4001 ? 50 : Math.min(15000, 400 * 2 ** Math.min(tries, 6)));
    };
  };
  connect();
  setInterval(() => { if (open()) socket!.send("ping"); }, 25000);
  addEventListener("pagehide", () => removeAwarenessStates(awareness, [doc.clientID], "leaving"));
  addEventListener("visibilitychange", () => { if (open()) socket!.send(hereNow()); });

  return {
    move: changes => new Promise(resolve => {
      if (!game || !revision || !mayWrite()) return resolve(false);
      const move: Move = { type: "move", id: crypto.randomUUID(), room: table, revision, changes };
      if (changes.length > 64 || !changes.length || JSON.stringify(move).length > 256 * 1024) return resolve(false);
      moves.set(move.id, { move, resolve });
      if (open()) socket!.send(JSON.stringify(move));
    }),
    doc, awareness, hello: () => hello,
    send: (text) => { if (open()) socket!.send(JSON.stringify(text)); },
    seed: (fn) => {
      seeding = [];
      try { fn(); } finally {
        const all = seeding;
        seeding = null;
        if (all.length && open()) socket!.send(frame(ROOM_UPDATE, Y.mergeUpdates(all)));
      }
    },
    mine: (op, key, value) => new Promise((resolve) => {
      if (!open()) return resolve(null);
      const id = String(++n);
      asked.set(id, resolve);
      socket!.send(JSON.stringify({ type: "mine", id, op, key, value } satisfies RoomText));
    }),
  };
}
