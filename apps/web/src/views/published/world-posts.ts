// What the page knows of world posts (plan/49-world-posts.md): whether to offer it, which helper writes, what it
// leaves out and what went up. Asked of the daemon when the owner is in the world, and again when it says so.
import { useSyncExternalStore } from "react";
import type { WorldPostsView } from "@egg/schema/world-posts";
import { del, get, post } from "../../api.ts";

let view: WorldPostsView | null = null;
let wanted = false;
const listeners = new Set<() => void>();
const set = (next: WorldPostsView | null): void => { view = next; listeners.forEach((fn) => fn()); };

export const useWorldPosts = (): WorldPostsView | null => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => view);

export async function readWorldPosts(): Promise<void> {
  wanted = true;
  set(await get<WorldPostsView>("/api/world-posts").catch(() => view));
}
/** The daemon said something changed. Nothing is asked until the owner has been to the world. */
export const worldPostsChanged = (): void => { if (wanted) void readWorldPosts(); };

/** Chooses a helper, turns it off with null, puts the offer off, or replaces the leave-out list. */
export async function setWorldPosts(body: { helper?: string | null; dismiss?: true; without?: string[] }): Promise<void> {
  const next = await post<WorldPostsView>("/api/world-posts", body).catch((e: Error) => { void readWorldPosts(); throw e; });
  set(next);
}
/** Changes the leave-out list from what it is now, not from what a view showed: two entries typed fast are both kept. */
export async function leaveOut(change: (have: string[]) => string[]): Promise<void> {
  if (!view) return;
  const without = change(view.without);
  set({ ...view, without });
  await setWorldPosts({ without });
}
export async function removeWorldPost(id: string): Promise<void> {
  await del(`/api/world-posts/${id}`);
  await readWorldPosts();
}
