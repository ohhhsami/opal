// A single ordered view per workspace. Only Apps holds the connection list. The local
// revision orders updates to voice and UI. Each sign-in has its own durable version.
import {
  appConnectionFacts, directBinding, requestedBindings, sameBinding, siteBinding,
  type AppBinding, type AppInventory, type AppStatus, type AppsView, type ConnectionsState,
} from "@egg/schema";
import type { AccessEvent } from "../runs/run-log.ts";
import type { Services } from "../services.ts";

type Snapshot = AppInventory & { open?: string | null; revision: number; sitesChecked: boolean; catalogChecked: boolean };
type Reading = { complete: Promise<Snapshot>; fast: () => Promise<Snapshot>; cancel: () => void };
type Registry = { account: string; epoch: number; sequence: number; last?: string; revision: number; reading?: Reading };
const registries = new WeakMap<Services, Registry>();
let serial = 0;
const next = () => serial = Math.max(Date.now(), serial + 1);

function registry(s: Services): Registry {
  let entry = registries.get(s);
  if (!entry || entry.account !== s.reach.setupMark) {
    entry?.reading?.cancel();
    entry = { account: s.reach.setupMark, epoch: next(), sequence: 0, revision: serial };
    registries.set(s, entry);
  }
  return entry;
}

export function stopApps(s: Services) {
  registries.get(s)?.reading?.cancel();
  registries.delete(s);
}

export const appRevision = (s: Services) => registry(s).revision;
export const appMark = (s: Services) => registry(s).epoch;
const empty = (revision: number): Snapshot => ({ connections: [], logins: [], catalogChecked: false, sitesChecked: false, revision });

function describe(snapshot: Snapshot, request = ""): AppStatus {
  const { revision, sitesChecked, catalogChecked, connections, logins } = snapshot;
  return { revision, sitesChecked, catalogChecked, ...appConnectionFacts(connections, logins, request, sitesChecked && catalogChecked) };
}

function notify(s: Services, snapshot: Snapshot) {
  // Never broadcast request-specific hostnames or private server addresses.
  s.egg.stream.emit({ type: "apps", status: describe(snapshot) });
}

/** Invalidate in-flight operations immediately. The update reaches an open orb even
 * when Settings isn't mounted, including renewals and changes from another Mac. */
export function appsChanged(s: Services) {
  if (!registries.has(s)) return;
  const r = registry(s);
  r.reading = undefined;
  r.last = undefined;
  r.epoch = r.revision = next();
  notify(s, empty(r.revision));
  void appInventory(s).catch(() => undefined);
}

export async function appConnections(s: Services): Promise<ConnectionsState> {
  return s.reach.begun ? s.reach.call<ConnectionsState>("GET", "/connections") : { connections: [] };
}

// Updated workers take both lists in one turn of the owner's Hub. During a rolling
// update the older endpoints still give independent evidence if one is unavailable.
async function read(s: Services, partial: Partial<Snapshot>, valid: () => boolean) {
  if (s.cloud.connected && s.reach.begun) {
    const all = await s.reach.call<AppInventory>("GET", "/apps/access").catch(() => undefined);
    if (!valid()) return;
    if (Array.isArray(all?.connections) && Array.isArray(all.logins)) {
      partial.connections = all.connections;
      partial.logins = all.logins;
      return;
    }
  }
  await Promise.allSettled([
    s.logins.view().then(v => { partial.logins = v.logins; partial.open = v.open; }),
    appConnections(s).then(v => { partial.connections = v.connections; }),
  ]);
}

function start(s: Services, r: Registry): Reading {
  const data: Partial<Snapshot> = {};
  const epoch = r.epoch;
  const sequence = ++r.sequence;
  const valid = () => sequence === r.sequence && registries.get(s) === r && r.account === s.reach.setupMark && r.epoch === epoch;
  const publish = (): Snapshot => {
    if (!valid()) return empty(epoch);
    const catalogChecked = Array.isArray(data.connections), sitesChecked = Array.isArray(data.logins);
    const connections = catalogChecked ? data.connections! : [], logins = sitesChecked ? data.logins! : [];
    const key = JSON.stringify([catalogChecked, sitesChecked, connections.map(c => [c.slug, c.name, c.how, c.state, c.at]), logins.map(l => [l.site, l.binding ?? l.at])]);
    const changed = key !== r.last;
    if (changed) { r.last = key; r.revision = next(); }
    const value = { connections, logins, open: data.open ?? s.logins.localState().open, catalogChecked, sitesChecked, revision: r.revision };
    if (changed) notify(s, value);
    return value;
  };
  // A slow inventory can delay the microphone only briefly. The first spoken
  // request, the picker and setup await the full check. Late results are streamed.
  const done = Promise.withResolvers<Snapshot>();
  const early = Promise.withResolvers<Snapshot>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(timer);
    clearTimeout(deadline);
    // A late reply still updates the orb unless a newer check has started.
    done.resolve(publish());
    if (r.reading?.complete === done.promise) r.reading = undefined;
  };
  const deadline = setTimeout(settle, 6000);
  void read(s, data, valid).then(settle, settle);
  const fast = () => {
    timer ??= setTimeout(() => early.resolve(publish()), 1200);
    return Promise.race([early.promise, done.promise]);
  };
  return { complete: done.promise, fast, cancel: () => { ++r.sequence; settle(); } };
}

export async function appInventory(s: Services, fast = false): Promise<Snapshot> {
  const r = registry(s);
  for (;;) {
    const epoch = r.epoch;
    const active = r.reading ??= start(s, r);
    const value = await (fast ? active.fast() : active.complete);
    if (registries.get(s) !== r || r.account !== s.reach.setupMark) return empty(epoch);
    if (epoch === r.epoch) return value;
  }
}

export async function appsView(s: Services): Promise<AppsView> {
  const inventory = await appInventory(s);
  return {
    status: describe(inventory),
    catalog: { cloud: s.reach.connected, own: s.reach.own, connections: inventory.connections },
    websites: { cloud: s.cloud.connected, ...s.logins.localState(), logins: inventory.logins },
  };
}

export async function appStatus(s: Services, request = ""): Promise<AppStatus> {
  return describe(await appInventory(s, !request), request);
}

export async function appCheck(s: Services, request: string, log: (event: AccessEvent) => void) {
  const inventory = await appInventory(s);
  if (s.reach.begun) log({ type: "app_check", connected: describe(inventory).connectedApps,
    sitesChecked: inventory.sitesChecked, catalogChecked: inventory.catalogChecked });
  return { facts: describe(inventory, request).facts, matches: requestedBindings(inventory, request) };
}

export async function appBindings(s: Services, request: string) {
  return requestedBindings(await appInventory(s), request);
}

export async function checkBindings(s: Services, bindings: AppBinding[]): Promise<"current" | "changed" | "unavailable"> {
  if (!bindings.length) return "current";
  const snapshot = await appInventory(s);
  const current = [...snapshot.connections.filter(c => c.state === "on").map(directBinding), ...snapshot.logins.map(siteBinding)];
  for (const b of bindings) {
    if (!(b.kind === "site" ? snapshot.sitesChecked : snapshot.catalogChecked)) return "unavailable";
    if (!current.some(c => sameBinding(c, b))) return "changed";
  }
  return "current";
}
