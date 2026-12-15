import type { AppStatus } from "@egg/schema";

/** Put in front of every silent context update. */
export const SILENT = "(On screen now. For you to know. Do not say it or reply to it.)";

export function hasApps(value: unknown): value is AppStatus {
  return !!value && typeof value === "object" && "revision" in value && typeof value.revision === "number"
    && "facts" in value && typeof value.facts === "string" && "connectedApps" in value && Array.isArray(value.connectedApps);
}

/** A session can hear the same change through the handshake, the stream and a
 * delayed tool answer. Carry only Apps fields forward, never a handoff receipt. */
export function liveApps(initial?: AppStatus) {
  let latest = initial;
  function accept(status: AppStatus) {
    if (latest && status.revision <= latest.revision) return false;
    const { revision, facts, connectedApps, sitesChecked, catalogChecked } = status;
    latest = { revision, facts, connectedApps, sitesChecked, catalogChecked };
    return true;
  }
  function result(value: unknown) {
    if (!hasApps(value)) return value;
    if (latest && value.revision < latest.revision) return { ...value, ...latest };
    accept(value);
    return value;
  }
  return { accept, result, latest: () => latest };
}
