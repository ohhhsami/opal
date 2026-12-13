import type { Sql } from "../store/sql.ts";
import { GUARD } from "./guard.ts";

export const ROOM_TARGET = 64;
export const ROOM_LIMIT = 80;
export const ROOM_DIRECTORY = "public/rooms";
export const ADMISSION_HEADER = "x-egg-world-admission";
const PENDING_MS = 60_000;
const RECHECK_MS = 10 * 60_000;

export const publicRoom = (room: number): string => room === 1 ? "public" : `public/${room}`;
export function roomNumber(value: string | null | undefined): number | null {
  return value && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}

export type SeatRequest = { ticket: string; account: string | null; from: string; prefer: number | null; skip: number[] };
type Seat = { room: number };
type Occupancy = Seat & { people: number; guests: number };

/** The directory counts pending upgrades as seats, so simultaneous arrivals cannot claim the same slot. */
export class Admissions {
  private readonly sql: Sql;

  constructor(sql: Sql) {
    this.sql = sql;
    sql.exec("CREATE TABLE IF NOT EXISTS public_rooms (room INTEGER PRIMARY KEY, people INTEGER NOT NULL, guests INTEGER NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS public_seats (ticket TEXT PRIMARY KEY, room INTEGER NOT NULL, account TEXT, address TEXT NOT NULL, at INTEGER NOT NULL, checked INTEGER)");
    sql.exec("CREATE INDEX IF NOT EXISTS public_seats_account ON public_seats (account)");
    sql.exec("CREATE INDEX IF NOT EXISTS public_seats_guest ON public_seats (address) WHERE account IS NULL");
    sql.exec("CREATE INDEX IF NOT EXISTS public_seats_check ON public_seats (checked, room)");
    sql.exec(`CREATE TRIGGER IF NOT EXISTS public_arrival AFTER INSERT ON public_seats BEGIN
      INSERT INTO public_rooms VALUES (new.room, 1, new.account IS NULL)
      ON CONFLICT(room) DO UPDATE SET people = people + 1, guests = guests + (new.account IS NULL);
    END`);
    sql.exec(`CREATE TRIGGER IF NOT EXISTS public_departure AFTER DELETE ON public_seats BEGIN
      UPDATE public_rooms SET people = people - 1, guests = guests - (old.account IS NULL) WHERE room = old.room;
    END`);
    sql.exec("INSERT OR IGNORE INTO public_rooms VALUES (1, 0, 0)");
  }

  reserve({ ticket, account, from, prefer, skip }: SeatRequest, now: number): number | null {
    this.sql.exec("DELETE FROM public_seats WHERE checked IS NULL AND at <= ?", now - PENDING_MS);
    if (!account && this.sql.exec("SELECT 1 FROM public_seats WHERE account IS NULL AND address = ? LIMIT ?", from, GUARD.guestsPerAddress).length >= GUARD.guestsPerAddress) return null;

    // A second window replaces the existing one in the same room, even if every other seat is taken.
    const existing = account && this.sql.exec<Seat>("SELECT room FROM public_seats WHERE account = ? ORDER BY at LIMIT 1", account)[0];
    const wanted = prefer && this.sql.exec<Occupancy>("SELECT room, people, guests FROM public_rooms WHERE room = ?", prefer)[0];
    const invited = wanted && (wanted.room === 1 || wanted.people > 0) && wanted.people < ROOM_LIMIT
      && (account || wanted.guests < Math.floor(ROOM_LIMIT * GUARD.guestShare)) && !skip.includes(wanted.room) ? wanted.room : null;
    const available = () => this.sql.exec<Seat>("SELECT room FROM public_rooms WHERE people < ? ORDER BY room LIMIT ?", ROOM_TARGET, skip.length + 1).find(s => !skip.includes(s.room))?.room;
    const next = () => this.sql.exec<Seat>("SELECT max(room) + 1 AS room FROM public_rooms")[0]!.room;
    const room = existing && !skip.includes(existing.room) ? existing.room : invited ?? available() ?? next();
    this.sql.exec("INSERT INTO public_seats (ticket, room, account, address, at) VALUES (?, ?, ?, ?, ?)", ticket, room, account, from, now);
    return room;
  }

  confirm(ticket: string, now: number): boolean {
    return this.sql.exec("UPDATE public_seats SET checked = ? WHERE ticket = ? RETURNING ticket", now, ticket).length > 0;
  }
  release(ticket: string): void { this.sql.exec("DELETE FROM public_seats WHERE ticket = ?", ticket); }
  occupied(room: number): boolean { return this.sql.exec("SELECT 1 FROM public_rooms WHERE room = ? AND people > 0", room).length > 0; }

  /** Reconcile missed disconnects against the WebSockets that survived, including hibernating sockets. */
  due(now: number): number[] {
    return this.sql.exec<Seat>("SELECT room FROM public_seats WHERE checked <= ? GROUP BY room ORDER BY min(checked) LIMIT 4", now - RECHECK_MS).map(s => s.room);
  }

  reconcile(room: number, live: string[], started: number): void {
    const tickets = new Set(live);
    for (const { ticket } of this.sql.exec<{ ticket: string }>("SELECT ticket FROM public_seats WHERE room = ? AND checked <= ?", room, started - RECHECK_MS)) {
      if (tickets.has(ticket)) this.confirm(ticket, started);
      else this.release(ticket);
    }
  }
}
