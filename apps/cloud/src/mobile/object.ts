// The Durable Object around one Mac's room: its SQLite and its sockets, which hibernate, so a Mac that keeps its
// socket open all day costs almost nothing while no phone talks to it. plan/57-phone-app.md.
import { DurableObject } from "cloudflare:workers";
import type { Sql } from "../store/sql.ts";
import { migrateMobile } from "../store/mobile.ts";
import { Room } from "./room.ts";
import { iceServers, type TurnEnv } from "./turn.ts";

export class MobileRoom extends DurableObject<Env> {
  #room: Room;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql: Sql = { exec: (q, ...p) => ctx.storage.sql.exec(q, ...(p as SqlStorageValue[])).toArray() as never[] };
    migrateMobile(sql);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.#room = new Room({
      sql,
      now: () => Date.now(),
      accept: (tags) => {
        const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
        ctx.acceptWebSocket(server, tags);
        return { socket: server, response: new Response(null, { status: 101, webSocket: client }) };
      },
      sockets: (tag) => ctx.getWebSockets(tag),
      ice: () => iceServers(env as unknown as TurnEnv),
    });
  }

  override fetch(request: Request): Promise<Response> { return this.#room.fetch(request); }

  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message === "string") await this.#room.heard(this.ctx.getTags(socket), message);
  }

  override webSocketClose(socket: WebSocket): void { this.#room.gone(this.ctx.getTags(socket)); }
  override webSocketError(socket: WebSocket): void { this.#room.gone(this.ctx.getTags(socket)); }
}
