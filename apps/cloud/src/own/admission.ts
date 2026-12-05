import type { Account } from "@egg/schema";
import { OWN_LIMITS, type MemberChange, type OwnWorld, type WorldEntry } from "@egg/schema/own-world";
import { roleIn } from "./state.ts";

export function entry(world: OwnWorld, me: Account | null, waiting: string[] = []): WorldEntry {
  if (world.visibility === "public" || !world.approval || roleIn(world, me) !== "visit") return "enter";
  if (!me) return "sign-in";
  if (world.players?.includes(me.name)) return "enter";
  return waiting.includes(me.name) ? "waiting" : "ask";
}

/** Apply one host action to the latest roster, even when several requests arrive together. */
export function changeMember(world: OwnWorld, { name, access }: MemberChange) {
  const editors = world.editors.filter(editor => editor !== name);
  const players = (world.players ?? []).filter(player => player !== name);
  if (access === "edit") editors.push(name);
  if (access === "play") players.push(name);
  if (players.length > 100 || editors.length > OWN_LIMITS.editors) return null;
  return { players, editors };
}
