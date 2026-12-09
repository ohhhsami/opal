// Whose a helper's object is (plan/50-shared-reach.md). The owner's helpers are named by their id. A copy's helpers,
// on the shared worker, are named by the copy and the id, so no copy reaches another's helper or the owner's.
import { COPY_ID } from "@egg/schema";
import { copyHub, OWN_HUB } from "./copy.ts";
import type { Hub } from "./hub.ts";

/** The name of a helper's object: its id for the owner, `<copy>-<id>` for a copy. */
export const helperObject = (copy: string | null, helper: string): string => (copy ? `${copy}-${helper}` : helper);

/** The copy and the helper's id an object's name stands for. */
export function whose(name: string): { copy: string | null; helper: string } {
  const m = /^([0-9a-f]{32})-(h_[a-z0-9_]{1,48})$/.exec(name);
  return m && COPY_ID.test(m[1]!) ? { copy: m[1]!, helper: m[2]! } : { copy: null, helper: name };
}

/** The hub a helper's object belongs to: the copy's own, or the owner's. */
export const hubOf = (env: Env, name: string): DurableObjectStub<Hub> => {
  const { copy } = whose(name);
  return env.HUB.getByName(copy ? copyHub(copy) : OWN_HUB);
};
