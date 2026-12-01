// Who has a published thing open in front of them now. Every frame holds one socket to the thing's room, whether or
// not people are in it together, and says when its page is put behind another. The owner sees the count in Published.
import type { Account } from "@egg/schema";

export type Present = { account: Account | null; away?: boolean };

/** People, not tabs: an account counts once however many tabs it has open, a guest once per tab. Pages put away do not count. */
export function countHere(peers: readonly (Present | null)[]): number {
  const accounts = new Set<string>();
  let guests = 0;
  for (const p of peers) {
    if (!p || p.away) continue;
    if (p.account) accounts.add(p.account.id);
    else guests += 1;
  }
  return accounts.size + guests;
}

/** People at one table of a thing (plan/35-world.md): everyone who has it open, in front of them or not. An account counts once. */
export function countAt(peers: readonly ({ account: Account | null; room?: string } | null)[], room: string): number {
  return countHere(peers.filter((p) => p && (p.room ?? "") === room).map((p) => ({ account: p!.account })));
}
