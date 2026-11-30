// What the page knows about publishing: the owner's account, what is online, what could be, and whether home is
// turned to Published. Kept here, apart from the app's own state, and refreshed when asked.
import { useSyncExternalStore } from "react";
import type { Site } from "@egg/schema";
import { get, post } from "../../api.ts";
import { toast } from "../../state.ts";

export type Published = Site & { url: string };
export type Candidate = { source: string; title: string; kind: "site" | "document"; together: boolean; login: "none" | "egg" };
export type Shelf = { network: string | null; account: { id: string; name: string } | null; mine: Published[]; candidates: Candidate[] };
type State = { shelf: Shelf | null; side: boolean; visit: { id: string; title: string; url: string } | null; signingIn: boolean; sharing: { source: string; title: string } | null };

let state: State = { shelf: null, side: false, visit: null, signingIn: false, sharing: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>): void => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };
export const usePublishing = <T,>(select: (s: State) => T): T => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => select(state));

export const turn = (side: boolean): void => set({ side });
export const leave = (): void => set({ visit: null });
/** Opens, or with null closes, the sharing of one thing. It is asked for, never offered. */
export const share = (sharing: State["sharing"]): void => { if (sharing) void refresh(); set({ sharing }); };

export async function refresh(): Promise<Shelf | null> {
  const shelf = await get<Shelf>("/api/published").catch(() => null);
  if (shelf) set({ shelf });
  return shelf;
}

/** The sign-in happens on the network's own page, in the browser. Egg waits for it to come back. */
export async function signIn(): Promise<void> {
  try {
    const { url } = await post<{ url: string }>("/api/account/sign-in");
    window.open(url, "_blank", "noopener");
    set({ signingIn: true });
    for (let i = 0; i < 300 && state.signingIn; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      if ((await refresh())?.account) break;
    }
  } catch (e) {
    toast((e as Error).message);
  }
  set({ signingIn: false });
}

export async function signOut(): Promise<void> {
  await post("/api/account/sign-out").catch(() => undefined);
  await refresh();
}

/** Opens a published thing inside Egg, as the owner. */
export async function visit(id: string, title: string): Promise<void> {
  try {
    const { url } = await get<{ url: string }>(`/api/everyone/${id}/visit`);
    set({ visit: { id, title, url } });
  } catch (e) {
    toast((e as Error).message);
  }
}
