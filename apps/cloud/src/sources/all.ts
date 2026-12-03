// Every source of app events the worker has, by name. A new source is an implementation here and a row in SOURCE_INFO.
import type { SourceName } from "@egg/schema";
import { composio } from "./composio.ts";
import type { Source } from "./source.ts";

export function sources(fetcher: typeof fetch = fetch): Record<SourceName, Source> {
  return { composio: composio(fetcher) };
}
