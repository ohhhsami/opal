// What the room shows as it fills up (plan/22-room-life.md): the lines dealt out to the boards, a TV for each
// hatchling whose computer is at work, and the camera framing the whole. Checked each frame at room level, and
// passed on only when something changed.
import type { Table } from "../life/areas.ts";
import { deal } from "../life/layout.ts";
import type { BoardRow, RoomCall } from "../types.ts";
import type { Engine } from "./engine.ts";

export type TvPlace = { id: string; x: number; z: number };
/** A phone booth set out, who is in it, and what its sign and bubble show. */
export type BoothPlace = { id: string; x: number; z: number; call: RoomCall | null };

export class RoomFill {
  private rows: BoardRow[] = [];
  private dealt = "";
  private tvKey = "";
  private tableKey = "";
  private boothKey = "";
  private engine: Engine;
  constructor(engine: Engine) { this.engine = engine; }

  setRows(rows: BoardRow[]): void {
    this.rows = rows;
    this.engine.living.life.setLines(rows.length);
    this.dealt = "";
  }

  /** Deals the lines again when the boards or who stands at them changed, and keeps the TVs and the framing in step. */
  check(): { boards?: BoardRow[][]; tvs?: TvPlace[]; tables?: Table[]; booths?: BoothPlace[] } {
    const life = this.engine.living.life;
    const at = life.boardOf();
    const key = `${life.layout.boards.length}|${[...at].join(",")}|${this.rows.map((r) => r.id).join(",")}`;
    const out: { boards?: BoardRow[][]; tvs?: TvPlace[]; tables?: Table[]; booths?: BoothPlace[] } = {};
    if (key !== this.dealt) {
      this.dealt = key;
      out.boards = deal(this.rows, life.layout.boards.length, (who) => at.get(who) ?? null);
    }
    const tvs = life.tvs();
    const tk = tvs.map((t) => `${t.id}@${t.x.toFixed(2)}`).join(",");
    if (tk !== this.tvKey) {
      this.tvKey = tk;
      out.tvs = tvs;
    }
    const calls = this.engine.living.calls;
    const booths = life.booths().map((b) => ({ ...b, call: calls.get(b.id) ?? null }));
    const bk = booths.map((b) => `${b.id}@${b.x.toFixed(2)}:${b.call?.at ?? ""}:${b.call?.icon ?? ""}:${b.call?.picture?.length ?? 0}:${b.call?.name ?? ""}`).join(",");
    if (bk !== this.boothKey) {
      this.boothKey = bk;
      out.booths = booths;
    }
    const tables = JSON.stringify(life.tables);
    if (tables !== this.tableKey) {
      this.tableKey = tables;
      out.tables = life.tables;
    }
    this.engine.fitRoom(life.layout.view);
    return out;
  }
}
