// Matches a request against the contract in @egg/schema. The table is built from CLOUD_ROUTES, so the two cannot drift.
import { CLOUD_ROUTES, HatchlingId } from "@egg/schema";

export type RouteName = keyof typeof CLOUD_ROUTES | "vaultDelete";
export type Match = { name: RouteName; id: string | null; params: Record<string, string> };

/** Routes this worker adds to the contract. */
const EXTRA: Record<string, string> = { vaultDelete: "DELETE /vault/:name" };

type Compiled = { name: RouteName; method: string; pattern: RegExp; keys: string[] };

const compiled: Compiled[] = Object.entries({ ...CLOUD_ROUTES, ...EXTRA }).map(([name, spec]) => {
  const [method, rawPath] = spec.split(" ") as [string, string];
  const keys: string[] = [];
  const source = rawPath.split("?")[0]!.split("/").map((part) => {
    if (!part.startsWith(":")) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    keys.push(part.slice(1));
    // A file key may hold slashes. Everything else is one segment.
    return part === ":key" ? "(.+)" : "([^/]+)";
  }).join("/");
  return { name: name as RouteName, method, pattern: new RegExp(`^${source}/?$`), keys };
});

export function matchRoute(method: string, pathname: string): Match | null {
  for (const route of compiled) {
    if (route.method !== method.toUpperCase()) continue;
    const m = route.pattern.exec(pathname);
    if (!m) continue;
    const params: Record<string, string> = {};
    try {
      route.keys.forEach((key, i) => (params[key] = decodeURIComponent(m[i + 1]!)));
    } catch {
      return null;
    }
    const id = params.id ?? null;
    if (id !== null && !HatchlingId.safeParse(id).success) return null;
    return { name: route.name, id, params };
  }
  return null;
}

/** A Library key is a path under /workspace/library. It may not climb out. */
export function safeKey(key: string): string | null {
  if (!key || key.length > 512 || key.startsWith("/") || key.includes("\0") || key.includes("\\")) return null;
  return key.split("/").some((part) => part === "" || part === "." || part === "..") ? null : key;
}
