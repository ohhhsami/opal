// The task board (plan/56-task-board.md): every request, in the column of whoever it waits on, with each move it made.
import type { OwnerRequest, RequestStatus } from "./events.ts";

/**
 * One move of a request: who made it (`owner`, or a hatchling id; `h_first` is Opal) and when. `status` and `note`
 * are where it went. `action` is something done to it that is not a status: asked, handed to `to`, answered, asked
 * again, made a goal, a held change approved.
 */
export type RequestMove = { at: string; by: string; status?: RequestStatus; note?: string | null; action?: "asked" | "handed" | "answered" | "again" | "goal" | "approved"; to?: string };

/** `pending`: whose move it is, `owner` or a hatchling id; null once it is closed. `failed`: open after its work failed. */
export type BoardTask = OwnerRequest & { updated: string; pending: string | null; failed: boolean; moves: RequestMove[] };
