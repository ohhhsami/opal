// Apps, setup checks and conversations read the same two lists (E9, E10).
import { appConnectionFacts, type ConnectionsState, type LoginsView } from "@egg/schema";
import type { AccessEvent } from "../runs/run-log.ts";
import type { Services } from "../services.ts";

export async function appConnections(s: Services): Promise<ConnectionsState> {
  return s.reach.begun ? s.reach.call<ConnectionsState>("GET", "/connections") : { connections: [] };
}

// A save, removal or replacement invalidates pending reads, even for the same host.
const revision = new WeakMap<Services, number>();
export function appsChanged(s: Services) {
  revision.set(s, (revision.get(s) ?? 0) + 1);
  reading.delete(s);
}
export const appMark = (s: Services) => JSON.stringify([s.reach.setupMark, revision.get(s)]);

// Coalesce overlapping voice and thinker reads. Never cache a completed check.
const reading = new WeakMap<Services, { mark: string; result: ReturnType<typeof snapshot> }>();
async function snapshot(s: Services) {
  let sites: LoginsView | undefined;
  let direct: ConnectionsState | undefined;
  const sources = [s.logins.view().then(v => sites = v), appConnections(s).then(v => direct = v)];
  // A slow source must not block the microphone or erase the other source's answer.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([Promise.allSettled(sources), new Promise(resolve => { timer = setTimeout(resolve, 1200); })]);
    return { sites, direct };
  } finally { clearTimeout(timer); }
}

export async function appStatus(s: Services, request = "", log?: (event: AccessEvent) => void): Promise<ReturnType<typeof appConnectionFacts>> {
  const account = s.reach.setupMark;
  const mark = appMark(s);
  let current = reading.get(s);
  if (!current || current.mark !== mark) {
    current = { mark, result: snapshot(s) };
    reading.set(s, current);
  }
  try {
    const { sites, direct } = await current.result;
    if (account !== s.reach.setupMark) {
      log?.({ type: "app_check", connected: [], sitesChecked: false, catalogChecked: false });
      return appConnectionFacts([], [], "", false);
    }
    if (mark !== appMark(s)) return appStatus(s, request, log);
    const catalogChecked = Array.isArray(direct?.connections);
    const sitesChecked = Array.isArray(sites?.logins);
    const catalog = catalogChecked ? direct!.connections : [];
    const saved = sitesChecked ? sites!.logins : [];
    if (s.reach.begun) log?.({ type: "app_check", connected: appConnectionFacts(catalog, saved).connectedApps, sitesChecked, catalogChecked });
    return appConnectionFacts(catalog, saved, request, catalogChecked && sitesChecked);
  } finally { if (reading.get(s) === current) reading.delete(s); }
}

export async function appContext(s: Services, request: string, log: (event: AccessEvent) => void) {
  return (await appStatus(s, request, log)).facts;
}
