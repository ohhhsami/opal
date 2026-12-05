// What a request about a world of someone's own says, read into shape before anything acts on it. Pure.
import { AccountName } from "@egg/schema";
import { OWN_KINDS, OWN_LIMITS, OWN_SIZES, type MemberChange, type OwnKind, type OwnSize } from "@egg/schema/own-world";
import { bagOf, isSlug, words } from "./clean.ts";
import type { OwnPatch } from "./store.ts";

export type MakeAsk = { name: string; about: string; kind: OwnKind; size: OwnSize };

/** A new world: a name. With no kind or size said it is a small room. Null when it is not understood. */
export function makeAsk(body: unknown): MakeAsk | null {
  const b = bagOf(body);
  if (!b || typeof b.name !== "string") return null;
  const name = words(b.name, OWN_LIMITS.name);
  const kind = b.kind ?? "room";
  const size = b.size ?? "small";
  if (!name || !OWN_KINDS.includes(kind as OwnKind) || !OWN_SIZES.includes(size as OwnSize)) return null;
  return { name, about: words(b.about, OWN_LIMITS.about), kind: kind as OwnKind, size: size as OwnSize };
}

/** A change to a world: only what was written. Null when any of it is not understood, so nothing is half done. */
export function patchAsk(body: unknown): (OwnPatch & { member?: MemberChange }) | null {
  const b = bagOf(body);
  if (!b) return null;
  const patch: OwnPatch & { member?: MemberChange } = {};
  if (b.approval !== undefined) {
    if (typeof b.approval !== "boolean") return null;
    patch.approval = b.approval;
  }
  if (b.member !== undefined) {
    const member = bagOf(b.member);
    const name = AccountName.safeParse(member?.name);
    const access = member?.access;
    if (!name.success || (access !== "play" && access !== "edit" && access !== "remove")) return null;
    patch.member = { name: name.data, access };
  }
  if (b.name !== undefined) {
    if (typeof b.name !== "string" || !words(b.name, OWN_LIMITS.name)) return null;
    patch.name = words(b.name, OWN_LIMITS.name);
  }
  if (b.about !== undefined) {
    if (typeof b.about !== "string") return null;
    patch.about = words(b.about, OWN_LIMITS.about);
  }
  if (b.visibility !== undefined) {
    if (b.visibility !== "public" && b.visibility !== "private") return null;
    patch.visibility = b.visibility;
  }
  if (b.placement !== undefined) {
    const point = bagOf(b.placement);
    if (patch.visibility !== "public" || !point) return null;
    const { x, y, z } = point;
    if (typeof x !== "number" || !Number.isFinite(x) || Math.abs(x) > 1e6 ||
        typeof y !== "number" || !Number.isFinite(y) || y < 0 || y > 1e4 ||
        typeof z !== "number" || !Number.isFinite(z) || Math.abs(z) > 1e6) return null;
    patch.placement = { x, y, z };
  }
  if (b.editors !== undefined) {
    if (!Array.isArray(b.editors)) return null;
    const names = b.editors.map((name) => AccountName.safeParse(name));
    if (names.some((name) => !name.success)) return null;
    const editors = [...new Set(names.map((name) => name.data!))];
    if (editors.length > OWN_LIMITS.editors) return null;
    patch.editors = editors;
  }
  if (b.start !== undefined) {
    if (!isSlug(b.start)) return null;
    patch.start = b.start;
  }
  return patch;
}
