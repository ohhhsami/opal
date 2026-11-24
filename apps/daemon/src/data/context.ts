import type { Definition } from "@egg/schema";
import type { Stream } from "../stream.ts";
import type { Db } from "./db.ts";

/** What the data layer needs from the egg it belongs to. */
export type DataCtx = {
  db: Db;
  stream: Stream;
  definition: () => Definition;
  commit: () => string | null;
};
