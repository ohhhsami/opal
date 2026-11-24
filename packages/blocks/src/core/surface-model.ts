// A2UI 1.0 surfaces, kept as plain state: the four message types, the flat component list, and path bindings.
// A page and a stage card are the same thing at different sizes.
import { A2UI_VERSION, type Component, EGG_CATALOG_ID, isBinding } from "@egg/schema";

export type SurfaceState = { surfaceId: string; catalogId: string; components: Map<string, Component>; dataModel: Record<string, unknown> };
export type Surfaces = Map<string, SurfaceState>;

export type A2uiMessage = { version: typeof A2UI_VERSION } & (
  | { createSurface: { surfaceId: string; catalogId?: string; components?: Component[]; dataModel?: Record<string, unknown> } }
  | { updateComponents: { surfaceId: string; components: Component[] } }
  | { updateDataModel: { surfaceId: string; path?: string; value: unknown } }
  | { deleteSurface: { surfaceId: string } }
);

export class A2uiError extends Error {
  code: "INTEGRITY_ERROR" | "VALIDATION_FAILED";
  constructor(code: A2uiError["code"], message: string) { super(message); this.code = code; }
}

const tokens = (path: string) => path.split("/").slice(1).map((t) => t.replace(/~1/g, "/").replace(/~0/g, "~"));

/** Reads a JSON Pointer from a data model. An undefined path renders gracefully as undefined. */
export function readPath(model: unknown, path: string): unknown {
  let at = model;
  for (const t of tokens(path)) {
    if (at === null || typeof at !== "object") return undefined;
    at = (at as Record<string, unknown>)[t];
  }
  return at;
}

/** Upsert at a path. A null value removes the key. Returns a new model; the old one is untouched. */
export function writePath(model: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const keys = tokens(path);
  if (!keys.length) return (value ?? {}) as Record<string, unknown>;
  const root = { ...model };
  let at: Record<string, unknown> = root;
  keys.slice(0, -1).forEach((k) => { at[k] = typeof at[k] === "object" && at[k] !== null ? { ...(at[k] as object) } : {}; at = at[k] as Record<string, unknown>; });
  const last = keys.at(-1)!;
  if (value === null) delete at[last]; else at[last] = value;
  return root;
}

/** Applies one A2UI message. Components may arrive one at a time and name children that arrive later. */
export function applyMessage(surfaces: Surfaces, message: A2uiMessage): Surfaces {
  if (message.version !== A2UI_VERSION) throw new A2uiError("VALIDATION_FAILED", `Unsupported A2UI version ${String(message.version)}`);
  const next = new Map(surfaces);
  if ("createSurface" in message) {
    const m = message.createSurface;
    if (next.has(m.surfaceId)) throw new A2uiError("INTEGRITY_ERROR", `Surface ${m.surfaceId} already exists`);
    const catalogId = m.catalogId ?? EGG_CATALOG_ID;
    if (catalogId !== EGG_CATALOG_ID) throw new A2uiError("VALIDATION_FAILED", `Unknown catalogue ${catalogId}`);
    next.set(m.surfaceId, { surfaceId: m.surfaceId, catalogId, dataModel: m.dataModel ?? {}, components: new Map((m.components ?? []).map((c) => [c.id, c])) });
  } else if ("updateComponents" in message) {
    const m = message.updateComponents;
    const s = next.get(m.surfaceId);
    if (!s) throw new A2uiError("INTEGRITY_ERROR", `No surface ${m.surfaceId}`);
    const components = new Map(s.components);
    for (const c of m.components) components.set(c.id, c);
    next.set(m.surfaceId, { ...s, components });
  } else if ("updateDataModel" in message) {
    const m = message.updateDataModel;
    const s = next.get(m.surfaceId);
    if (!s) throw new A2uiError("INTEGRITY_ERROR", `No surface ${m.surfaceId}`);
    next.set(m.surfaceId, { ...s, dataModel: writePath(s.dataModel, m.path ?? "/", m.value) });
  } else if ("deleteSurface" in message) next.delete(message.deleteSurface.surfaceId);
  return next;
}

/** A prop is a literal or a binding. Bindings resolve against the surface's data model. */
export function resolve<T = unknown>(value: unknown, model: unknown): T | undefined {
  return (isBinding(value) ? readPath(model, value["@path"]) : value) as T | undefined;
}

export const pageMessages = (surfaceId: string, components: Component[], dataModel: Record<string, unknown>): A2uiMessage[] => [
  { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: EGG_CATALOG_ID, dataModel } },
  { version: A2UI_VERSION, updateComponents: { surfaceId, components } },
];
