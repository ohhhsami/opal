import { places, type ItemRef, type PersonalPlace, type PersonalRow, type WorkspaceSummary } from "@egg/schema";
import { useSyncExternalStore } from "react";
import { get, post } from "../api.ts";
import { getState, go, toast } from "../state.ts";
import { closeWeb, openWeb, visit } from "../views/published/store.ts";

let snapshot: WorkspaceSummary & { offline: boolean; version: number } = {
  rows: [],
  folders: [],
  hasItems: false,
  pins: [],
  bindings: {},
  offline: false,
  version: 0,
};
const listeners = new Set<() => void>();
const sub = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export function usePersonal() {
  return useSyncExternalStore(sub, () => snapshot);
}
let version = 0;
let timer: ReturnType<typeof setTimeout>;
let start = "";
export function queryString() {
  const params = new URLSearchParams({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (start) params.set("start", start);
  return "?" + params;
}
export function calendarStart(date: string) {
  start = date;
  invalidate();
}
function publish(next: typeof snapshot) {
  snapshot = next;
  for (const f of listeners) f();
}
function pendingKey(workspace: string) {
  return "opal:live-dismissals:" + workspace;
}
function dismissals(workspace: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(pendingKey(workspace)) ?? "[]");
  } catch {
    return [];
  }
}
function storeDismissals(workspace: string, keys: string[]) {
  try {
    localStorage.setItem(pendingKey(workspace), JSON.stringify(keys));
  } catch {
    /* Storage unavailable in this browser. */
  }
}
async function restoreDismissals(next: WorkspaceSummary) {
  if (!next.workspace) return;
  const workspace = next.workspace;
  const pending = dismissals(workspace);
  for (const key of pending) {
    const r = next.rows.find((r) => r.kind === "live" && r.key === key);
    if (r && !r.collapsed) {
      r.collapsed = true;
      try {
        await post("/api/personal/action" + queryString(), { key: r.key, revision: r.revision, op: "collapse", workspace });
      } catch {
        continue;
      }
    }
    storeDismissals(
      workspace,
      dismissals(workspace).filter((k) => k !== key),
    );
  }
}
export function invalidate() {
  const request = ++version;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const next = await get<WorkspaceSummary>("/api/personal" + queryString());
      if (!Array.isArray(next.rows) || !Array.isArray(next.pins)) throw new Error("Workspace unavailable");
      if (request !== version) return;
      await restoreDismissals(next);
      if (request === version) publish({ ...next, offline: false, version: request });
    } catch {
      if (request === version) publish({ ...snapshot, offline: true });
    }
  }, 20);
}
/** Recheck the workspace only when a canvas edit could change where a swipe lands. */
export function canvasCreationsChanged() {
  const { cards, ink, items } = getState();
  if (Boolean(cards.length || ink.length || items.length) !== snapshot.hasCreations) invalidate();
}
export function act(row: PersonalRow, op: string, extra: Record<string, string | boolean> = {}) {
  if (op === "collapse" && snapshot.workspace) {
    const workspace = snapshot.workspace;
    storeDismissals(workspace, [...new Set([...dismissals(workspace), row.key])]);
    publish({ ...snapshot, rows: snapshot.rows.map((r) => (r.key === row.key ? { ...r, collapsed: true } : r)) });
    invalidate();
    return Promise.resolve();
  }
  return post("/api/personal/action" + queryString(), { key: row.key, revision: row.revision, op, ...extra })
    .then(invalidate)
    .catch((e: Error) => {
      toast(e.message);
      invalidate();
    });
}
export function clearChecked() {
  void post("/api/personal/clear-checked" + queryString(), {})
    .then(invalidate)
    .catch((e: Error) => toast(e.message));
}
export function pin(place: PersonalPlace, on: boolean) {
  if (!snapshot.workspace) return;
  void post("/api/personal/pin", { place, on, workspace: snapshot.workspace })
    .then(invalidate)
    .catch((e: Error) => toast(e.message));
}
/** Home already knows whether this workspace has something for Published. */
export const openWorkspaceWeb = () => openWeb(undefined, snapshot.offline ? undefined : snapshot.hasCreations);

export function destination(place: PersonalPlace) {
  closeWeb();
  go({ chat: false, personal: place, page: null, room: false, record: null, stage: "closed", overlay: null, personalSource: undefined });
}
export function openOriginal(item: ItemRef, title = "") {
  if (item.kind === "curio") {
    const row = snapshot.rows.find((r) => r.source.kind === "curio" && r.source.id === item.id);
    if (row?.curio) window.open(row.curio.url, "_blank", "noopener,noreferrer");
    return;
  }
  const nav = getState().nav;
  if (nav.personal && !history.state?.personalOriginal) history.pushState({ personalOriginal: nav.personal }, "");
  if (item.kind === "page") go({ page: item.id, stage: "closed", room: false, record: null, overlay: null, personal: nav.personal });
  else if (item.kind === "record") go({ record: item.id, overlay: null });
  else if (item.kind === "file") go({ overlay: "file", subject: item.id });
  else if (item.kind === "conversation")
    void post("/api/threads/" + encodeURIComponent(item.id) + "/open")
      .then(() => go({ stage: "open" }))
      .catch((e: Error) => toast(e.message));
  else if (item.kind === "publication") void visit(item.id, title);
  else go({ personalSource: item });
}
export function backOriginal() {
  if (!getState().nav.personal) return false;
  go({ page: null, room: false, record: null, overlay: null, personal: getState().nav.personal, personalSource: undefined });
  if (history.state?.personalOriginal) history.back();
  return true;
}
export function linkedView(place: PersonalPlace) {
  const query = new URLSearchParams(location.search);
  return query.get("personal") === place ? query.get("view")?.toLowerCase() : undefined;
}
export function listenPersonal() {
  const linked = places.find((p) => p === new URLSearchParams(location.search).get("personal"));
  if (linked) destination(linked);
  const wake = () => {
    publish({ ...snapshot });
    invalidate();
  };
  const back = () => {
    const n = getState().nav;
    if (n.personal && (n.personalSource || n.record || n.page || n.overlay)) backOriginal();
  };
  const timer = setInterval(wake, 60000);
  addEventListener("focus", wake);
  addEventListener("online", wake);
  addEventListener("pageshow", wake);
  addEventListener("popstate", back);
  document.addEventListener("visibilitychange", wake);
  invalidate();
  return () => {
    clearInterval(timer);
    removeEventListener("focus", wake);
    removeEventListener("online", wake);
    removeEventListener("pageshow", wake);
    removeEventListener("popstate", back);
    document.removeEventListener("visibilitychange", wake);
  };
}
