// The page's calls about worlds of someone's own (OWN_ROUTES in @egg/schema/own-world). On the web they go to the
// network with the visitor's session. Inside Egg the page has no session of its own: Egg makes the call for it.
import type { MemberChange, WorldEntry, OwnKind, OwnLive, OwnLiveSeen, OwnScene, OwnSeen, OwnSize, OwnWorld, SceneProblem } from "@egg/schema/own-world";
import type { CellRange } from "@egg/schema/world";
import { inEgg, token } from "../api.ts";

/** A call the network or Egg refused. `status` 409: someone else wrote the scene first. 401: not signed in. */
export class OwnError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
const TIMEOUT_MS = 30_000;
const said = (body: unknown, status: number): string => (body as { error?: string } | null)?.error ?? `The world answered ${status}`;

async function direct<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(path, { method, headers, credentials: "same-origin", body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const answer = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) throw new OwnError(said(answer, res.status), res.status);
  return answer as T;
}

// Calls made through Egg, by number, until Egg answers each.
type Waiting = { resolve: (body: unknown) => void; reject: (e: Error) => void; timer: number };
const waiting = new Map<number, Waiting>();
let calls = 0;
let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data as { type?: string; n?: number; ok?: boolean; status?: number; body?: unknown } | null;
    if (!m || m.type !== "egg:result" || typeof m.n !== "number") return;
    const call = waiting.get(m.n);
    if (!call) return;
    waiting.delete(m.n);
    clearTimeout(call.timer);
    if (m.ok) call.resolve(m.body);
    else call.reject(new OwnError(said(m.body, m.status ?? 0), m.status ?? 0));
  });
}
function throughEgg<T>(method: Method, path: string, body?: unknown): Promise<T> {
  listen();
  const n = (calls += 1);
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => { waiting.delete(n); reject(new OwnError("Opal did not answer", 0)); }, TIMEOUT_MS);
    waiting.set(n, { resolve: resolve as (body: unknown) => void, reject, timer });
    parent.postMessage({ type: "egg:call", n, method, path, body }, "*");
  });
}

/** One call. Inside Egg it is Egg that makes it, as the owner. */
export function ownApi<T>(method: Method, path: string, body?: unknown): Promise<T> {
  return inEgg ? throughEgg<T>(method, path, body) : direct<T>(method, path, body);
}

const at = (world: string, scene?: string): string => `/worlds/${encodeURIComponent(world)}${scene === undefined ? "" : `/scenes/${encodeURIComponent(scene)}`}`;
export type SceneRead = { scene: OwnScene; version: number };
/** `refused`: a rule had an unknown when or do, and nothing was kept. */
export type SceneWritten = { scene: OwnScene; version: number; problems: SceneProblem[]; refused?: boolean };
export type NewWorld = { name: string; about?: string; kind: OwnKind; size: OwnSize };
export type WorldPatch = { member?: MemberChange; approval?: boolean; placement?: OwnWorld["placement"]; name?: string; about?: string; visibility?: "public" | "private"; editors?: string[]; start?: string };

// Reading needs no more than the visiting session Egg hands the page. Inside Egg without one, Egg reads for it.
async function read<T>(path: string): Promise<T> {
  if (inEgg && !token) {
    try { return await throughEgg<T>("GET", path); }
    catch (error) { if (!(error instanceof OwnError) || error.status !== 401) throw error; }
  }
  return direct<T>("GET", path);
}
export const getEntry = (world: string) => read<{ entry: WorldEntry }>(at(world) + "/entry");
export const requestEntry = (world: string, cancel = false) => ownApi<{ entry: WorldEntry }>(cancel ? "DELETE" : "POST", at(world) + "/entry");
export const getWorld = (world: string): Promise<OwnSeen> => read<OwnSeen>(at(world));
export const getScene = (world: string, scene: string): Promise<SceneRead> => read<SceneRead>(at(world, scene));
export const findWorlds = (q: string): Promise<{ worlds: OwnLive[] }> => direct<{ worlds: OwnLive[] }>("GET", `/worlds?q=${encodeURIComponent(q)}`);
/**
 * The live worlds standing in these cells of the shared world. `at` is where the person is: those near are sent
 * with what is inside them. `have` names the miniatures this page already holds, so they are not sent again.
 */
export function getLives(c: CellRange, at: { x: number; y: number; z: number }, have: readonly string[] = []): Promise<{ worlds: OwnLiveSeen[] }> {
  const where = `&x=${Math.round(at.x)}&y=${Math.round(at.y)}&z=${Math.round(at.z)}`;
  return direct<{ worlds: OwnLiveSeen[] }>("GET", `/world/lives?x0=${c.x0}&x1=${c.x1}&z0=${c.z0}&z1=${c.z1}${where}${have.length ? `&have=${have.map(encodeURIComponent).join(",")}` : ""}`);
}

export const myWorlds = (): Promise<{ worlds: OwnWorld[] }> => ownApi<{ worlds: OwnWorld[] }>("GET", "/worlds/mine");
export const makeWorld = (input: NewWorld): Promise<{ world: OwnWorld }> => ownApi<{ world: OwnWorld }>("POST", "/worlds", input);
export const patchWorld = (world: string, patch: WorldPatch): Promise<{ world: OwnWorld }> => ownApi<{ world: OwnWorld }>("PATCH", at(world), patch);
export const removeWorld = (world: string): Promise<unknown> => ownApi<unknown>("DELETE", at(world));
/** Saves a scene whole. `base` is the version it was read at: an older one than is kept is refused with 409. */
export const putScene = (world: string, scene: string, body: { scene: OwnScene; name?: string; base?: number; existing?: boolean }): Promise<SceneWritten> => ownApi<SceneWritten>("PUT", at(world, scene), body);
export const removeScene = (world: string, scene: string): Promise<unknown> => ownApi<unknown>("DELETE", at(world, scene));
