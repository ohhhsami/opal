// A game shared in the world is opened at a table of its own (plan/35-world.md): the published thing's room named
// by the share. Whoever opens that share sits at that table; another share of the same game is another table.
import type { Share } from "@egg/schema/world";
import type { Ctx } from "./ctx.ts";
import { openThing } from "./opening.ts";

export function openTable(ctx: Ctx, share: Share): void {
  if (share.thing) openThing(ctx, { id: share.thing.id, title: share.thing.title, room: share.id });
}
