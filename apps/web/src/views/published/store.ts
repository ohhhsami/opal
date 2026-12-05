// What the page knows about publishing: the owner's account, what is online, what could be, and whether home is
// turned to Published. Kept here, apart from the app's own state, and refreshed when asked.
import { useSyncExternalStore } from "react";
import type { Site } from "@egg/schema";
import { get, post } from "../../api.ts";
import { toast } from "../../state.ts";

/** `here`: how many people have it open in front of them now. */
export type Published = Site & { url: string; here?: number };
export type Candidate = { source: string; title: string; kind: "site" | "document"; together: boolean; login: "none" | "egg" };
export type Shelf = { network: string | null; account: { id: string; name: string } | null; hasCreations: boolean; mine: Published[]; mineUnavailable?: boolean; candidates: Candidate[] };
/** Where in Published the owner is: their own things, or the world above them. */
export type Place = "mine" | "everyone";
type State = { shelf: Shelf | null; side: boolean; place: Place; visit: { id: string; title: string; url: string; room?: string } | null; signingIn: boolean; signInAt: string | null; sharing: { source: string; title: string } | null };

let state: State = { shelf: null, side: false, place: "mine", visit: null, signingIn: false, signInAt: null, sharing: null };
let opening = 0;
let shelfVersion = 0;
export const shelfFreshMs = 20_000;
let fetchedAt = -Infinity;
let listing: Promise<Shelf | null> | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>): void => { state = { ...state, ...patch }; listeners.forEach((fn) => fn()); };
export const usePublishing = <T,>(select: (s: State) => T): T => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => select(state));

/** A sideways turn lands on the world until the owner has something of their own. Share can still go straight to Published. */
export async function openWeb(place?: Place, hasCreations?: boolean): Promise<void> {
  const request = ++opening;
  const checking = warmShelf();
  const shelf = state.shelf ?? (place || hasCreations ? null : await checking);
  if (request !== opening) return;
  const landing = place ?? ((hasCreations ?? shelf?.hasCreations) || shelf?.mine.length ? "mine" : "everyone");
  if (state.side) { leave(); goTo(landing); }
  else set({ side: true, place: landing });
}

export function closeWeb(): void {
  opening += 1;
  if (state.side || state.visit) set({ side: false, visit: null });
}
export const setPlace = (place: Place): void => { if (place !== state.place) set({ place }); };
/** Goes to one part of Published, from its own navigation. */
export const goTo = (place: Place): void => {
  const scroller = document.querySelector<HTMLElement>(".pub-scroll");
  scroller?.scrollTo({ top: place === "everyone" ? 0 : scroller.clientHeight, behavior: "smooth" });
  set({ place });
};
export const leave = (): void => set({ visit: null });
/** Opens, or with null closes, the sharing of one thing. It is asked for, never offered. */
export const share = (sharing: State["sharing"]): void => { if (sharing) void refresh(); set({ sharing }); };

/** Swipes reuse a recent listing and share any background read already in flight. */
export function warmShelf(maxAge = shelfFreshMs): Promise<Shelf | null> {
  if (listing) return listing;
  if (state.shelf && Date.now() - fetchedAt < maxAge) return Promise.resolve(state.shelf);
  return refresh();
}

/** Explicit refreshes after account or publication changes supersede earlier reads. */
export function refresh(): Promise<Shelf | null> {
  const version = ++shelfVersion;
  const request = readShelf(version).finally(() => {
    if (listing === request) listing = null;
  });
  listing = request;
  return request;
}

async function readShelf(version: number): Promise<Shelf | null> {
  const shelf = await get<Shelf>("/api/published").catch(() => null);
  if (version !== shelfVersion) return state.shelf;
  const previous = state.shelf;
  if (shelf?.mineUnavailable && previous?.account && previous.account.id === shelf.account?.id && previous.network === shelf.network) {
    shelf.mine = previous.mine;
    const online = new Set(shelf.mine.map(site => site.source));
    shelf.candidates = shelf.candidates.filter(c => !online.has(c.source));
  }
  if (shelf) {
    fetchedAt = shelf.mineUnavailable ? -Infinity : Date.now();
    set({ shelf });
  }
  return shelf;
}

/** The publish response already has the live address. An older gallery request may still be in flight. */
export async function publishSite(source: string, visibility: Published["visibility"], title: string): Promise<void> {
  const site = await post<Published>("/api/published", { source, visibility, title });
  const shelf = state.shelf;
  if (!shelf || shelf.account?.id !== site.owner.id) return;
  shelfVersion++;
  set({ shelf: { ...shelf, mine: [site, ...shelf.mine.filter(m => m.id !== site.id)], candidates: shelf.candidates.filter(c => c.source !== site.source) } });
}

/**
 * The sign-in happens on the network's own page, in the browser. The tab is opened at once, in the click itself:
 * a browser lets a page open a tab only then, and the address is not known until the daemon has asked for it.
 * If the tab was refused all the same, `signInAt` is the address, shown as a link to press.
 */
export async function signIn(): Promise<void> {
  const tab = window.open("about:blank", "_blank");
  set({ signingIn: true, signInAt: null });
  try {
    const { url } = await post<{ url: string }>("/api/account/sign-in");
    if (tab && !tab.closed) { tab.opener = null; tab.location.href = url; } else set({ signInAt: url });
    for (let i = 0; i < 300 && state.signingIn; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      if ((await refresh())?.account) break;
    }
  } catch (e) {
    tab?.close();
    toast((e as Error).message);
  }
  set({ signingIn: false, signInAt: null });
}
/** Gives up waiting for a sign-in. */
export const stopSignIn = (): void => set({ signingIn: false, signInAt: null });

export async function signOut(): Promise<void> {
  await post("/api/account/sign-out").catch(() => undefined);
  await refresh();
}

/** Opens a published thing inside Egg, as the owner. `room`: at a table of its own, for a game shared in the world. */
export async function visit(id: string, title: string, room?: string): Promise<void> {
  try {
    const { url } = await get<{ url: string }>(`/api/everyone/${id}/visit${room ? `?room=${encodeURIComponent(room)}` : ""}`);
    set({ visit: { id, title, url, room } });
  } catch (e) {
    toast((e as Error).message);
  }
}
