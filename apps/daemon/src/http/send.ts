// A file sent as the answer to a request.
import { createReadStream } from "node:fs";
import type { ServerResponse } from "node:http";

/** A file that is gone or cannot be read by the time it is sent ends that answer, not the daemon. */
export function sendFile(path: string, res: ServerResponse, range?: { start: number; end: number }): void {
  const file = createReadStream(path, range);
  file.on("error", () => res.destroy());
  res.on("close", () => file.destroy());
  file.pipe(res);
}
