// Pinning from the app: the owner's own pins. The rail and a record's page both use it.
import type { Pin } from "@egg/schema";
import { post } from "./api.ts";
import { setState, toast } from "./state.ts";

/** Pins or unpins a page or a record, by its id. */
export function setPin(id: string, on: boolean): void {
  void post<{ pins: Pin[] }>("/api/pins", { page: id, on }).then((r) => setState({ pins: r.pins })).catch((e: Error) => toast(e.message));
}
