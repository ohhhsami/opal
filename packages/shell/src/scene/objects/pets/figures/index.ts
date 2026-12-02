// The figures (plan/38-figure-look.md): bodies of every kind in the outline look, each a creature document as a
// hatchling would write one. They are in Egg's one list beside the ten and the Monsters, they are most of who is
// about in the world, and they are what the make-a-creature skill shows as examples.
import { clampCreature } from "@egg/schema/creature";
import type { CreatureDoc } from "@egg/schema/creature";
import bit from "./bit.json" with { type: "json" };
import blub from "./blub.json" with { type: "json" };
import burr from "./burr.json" with { type: "json" };
import cap from "./cap.json" with { type: "json" };
import crawl from "./crawl.json" with { type: "json" };
import iris from "./iris.json" with { type: "json" };
import kettle from "./kettle.json" with { type: "json" };
import kid from "./kid.json" with { type: "json" };
import kite from "./kite.json" with { type: "json" };
import lub from "./lub.json" with { type: "json" };
import mitt from "./mitt.json" with { type: "json" };
import nimbus from "./nimbus.json" with { type: "json" };
import pawn from "./pawn.json" with { type: "json" };
import pear from "./pear.json" with { type: "json" };
import prism from "./prism.json" with { type: "json" };
import smile from "./smile.json" with { type: "json" };
import standee from "./standee.json" with { type: "json" };
import telly from "./telly.json" with { type: "json" };
import topper from "./topper.json" with { type: "json" };
import totem from "./totem.json" with { type: "json" };
import wick from "./wick.json" with { type: "json" };
import zag from "./zag.json" with { type: "json" };
import gob from "./gob.json" with { type: "json" };
import blot from "./blot.json" with { type: "json" };
import tri from "./tri.json" with { type: "json" };
import mask from "./mask.json" with { type: "json" };
import noodle from "./noodle.json" with { type: "json" };
import statik from "./static.json" with { type: "json" };
import peeps from "./peeps.json" with { type: "json" };
import palm from "./palm.json" with { type: "json" };
import watt from "./watt.json" with { type: "json" };
import ooo from "./ooo.json" with { type: "json" };
import slacks from "./slacks.json" with { type: "json" };

/** As written, in the order the list shows them: the odd ones first. */
const WRITTEN: unknown[] = [gob, blot, tri, mask, noodle, statik, peeps, palm, watt, ooo, slacks, zag, iris, totem, burr, topper, prism, telly, bit, pawn, standee, kite, smile, lub, mitt, crawl, wick, kettle, nimbus, cap, pear, blub, kid];

/** Every figure by its name, which is its reference. Clamped once, as any document is. */
export const FIGURES: Record<string, CreatureDoc> = Object.fromEntries(WRITTEN.map((raw) => {
  const { doc } = clampCreature(raw);
  return [doc.id, doc];
}));
