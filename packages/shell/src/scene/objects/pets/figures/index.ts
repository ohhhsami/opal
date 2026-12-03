// The figures (plan/38-figure-look.md): bodies of every kind in the outline look, each a creature document as a
// hatchling would write one. They are in Egg's one list beside the ten and the Monsters, they are most of who is
// about in the world, and they are what the make-a-creature skill shows as examples.
import { clampCreature } from "@egg/schema/creature";
import type { CreatureDoc } from "@egg/schema/creature";
import boing from "./boing.json" with { type: "json" };
import flurry from "./flurry.json" with { type: "json" };
import grump from "./grump.json" with { type: "json" };
import jot from "./jot.json" with { type: "json" };
import ravel from "./ravel.json" with { type: "json" };
import scrawl from "./scrawl.json" with { type: "json" };
import scuff from "./scuff.json" with { type: "json" };
import spira from "./spira.json" with { type: "json" };
import tangle from "./tangle.json" with { type: "json" };
import twirl from "./twirl.json" with { type: "json" };
import babel from "./babel.json" with { type: "json" };
import cipher from "./cipher.json" with { type: "json" };
import eek from "./eek.json" with { type: "json" };
import glaze from "./glaze.json" with { type: "json" };
import huh from "./huh.json" with { type: "json" };
import kao from "./kao.json" with { type: "json" };
import prompt from "./prompt.json" with { type: "json" };
import semi from "./semi.json" with { type: "json" };
import slash from "./slash.json" with { type: "json" };
import typo from "./typo.json" with { type: "json" };
import brine from "./brine.json" with { type: "json" };
import froth from "./froth.json" with { type: "json" };
import gup from "./gup.json" with { type: "json" };
import holo from "./holo.json" with { type: "json" };
import maw from "./maw.json" with { type: "json" };
import midge from "./midge.json" with { type: "json" };
import relay from "./relay.json" with { type: "json" };
import spout from "./spout.json" with { type: "json" };
import visor from "./visor.json" with { type: "json" };
import wen from "./wen.json" with { type: "json" };
import brim from "./brim.json" with { type: "json" };
import brow from "./brow.json" with { type: "json" };
import lobe from "./lobe.json" with { type: "json" };
import nosey from "./nosey.json" with { type: "json" };
import pony from "./pony.json" with { type: "json" };
import puff from "./puff.json" with { type: "json" };
import specs from "./specs.json" with { type: "json" };
import tress from "./tress.json" with { type: "json" };
import twin from "./twin.json" with { type: "json" };
import whisk from "./whisk.json" with { type: "json" };
import bead from "./bead.json" with { type: "json" };
import cumulus from "./cumulus.json" with { type: "json" };
import fluff from "./fluff.json" with { type: "json" };
import fount from "./fount.json" with { type: "json" };
import slosh from "./slosh.json" with { type: "json" };
import squall from "./squall.json" with { type: "json" };
import ace from "./ace.json" with { type: "json" };
import ahem from "./ahem.json" with { type: "json" };
import atom from "./atom.json" with { type: "json" };
import badum from "./badum.json" with { type: "json" };
import banner from "./banner.json" with { type: "json" };
import beard from "./beard.json" with { type: "json" };
import bellow from "./bellow.json" with { type: "json" };
import bit from "./bit.json" with { type: "json" };
import blot from "./blot.json" with { type: "json" };
import blub from "./blub.json" with { type: "json" };
import burr from "./burr.json" with { type: "json" };
import bust from "./bust.json" with { type: "json" };
import cachet from "./cachet.json" with { type: "json" };
import cap from "./cap.json" with { type: "json" };
import chalk from "./chalk.json" with { type: "json" };
import crawl from "./crawl.json" with { type: "json" };
import cutout from "./cutout.json" with { type: "json" };
import dancer from "./dancer.json" with { type: "json" };
import digit from "./digit.json" with { type: "json" };
import diorama from "./diorama.json" with { type: "json" };
import doodle from "./doodle.json" with { type: "json" };
import drip from "./drip.json" with { type: "json" };
import effigy from "./effigy.json" with { type: "json" };
import ember from "./ember.json" with { type: "json" };
import envoy from "./envoy.json" with { type: "json" };
import eyeful from "./eyeful.json" with { type: "json" };
import gent from "./gent.json" with { type: "json" };
import glitch from "./glitch.json" with { type: "json" };
import glyph from "./glyph.json" with { type: "json" };
import gob from "./gob.json" with { type: "json" };
import grin from "./grin.json" with { type: "json" };
import gyro from "./gyro.json" with { type: "json" };
import inky from "./inky.json" with { type: "json" };
import iris from "./iris.json" with { type: "json" };
import ixion from "./ixion.json" with { type: "json" };
import jar from "./jar.json" with { type: "json" };
import juggle from "./juggle.json" with { type: "json" };
import kettle from "./kettle.json" with { type: "json" };
import kid from "./kid.json" with { type: "json" };
import kite from "./kite.json" with { type: "json" };
import kreisel from "./kreisel.json" with { type: "json" };
import lantern from "./lantern.json" with { type: "json" };
import lint from "./lint.json" with { type: "json" };
import lub from "./lub.json" with { type: "json" };
import luck from "./luck.json" with { type: "json" };
import lum from "./lum.json" with { type: "json" };
import mala from "./mala.json" with { type: "json" };
import mask from "./mask.json" with { type: "json" };
import mitt from "./mitt.json" with { type: "json" };
import murmur from "./murmur.json" with { type: "json" };
import nag from "./nag.json" with { type: "json" };
import neve from "./neve.json" with { type: "json" };
import nimbus from "./nimbus.json" with { type: "json" };
import noodle from "./noodle.json" with { type: "json" };
import obol from "./obol.json" with { type: "json" };
import ogle from "./ogle.json" with { type: "json" };
import ooo from "./ooo.json" with { type: "json" };
import orrery from "./orrery.json" with { type: "json" };
import palm from "./palm.json" with { type: "json" };
import pappus from "./pappus.json" with { type: "json" };
import pawn from "./pawn.json" with { type: "json" };
import pear from "./pear.json" with { type: "json" };
import peeps from "./peeps.json" with { type: "json" };
import pilchard from "./pilchard.json" with { type: "json" };
import pip from "./pip.json" with { type: "json" };
import plumb from "./plumb.json" with { type: "json" };
import prism from "./prism.json" with { type: "json" };
import quasar from "./quasar.json" with { type: "json" };
import queen from "./queen.json" with { type: "json" };
import regent from "./regent.json" with { type: "json" };
import saguaro from "./saguaro.json" with { type: "json" };
import scarab from "./scarab.json" with { type: "json" };
import sconce from "./sconce.json" with { type: "json" };
import servo from "./servo.json" with { type: "json" };
import shack from "./shack.json" with { type: "json" };
import skip from "./skip.json" with { type: "json" };
import slab from "./slab.json" with { type: "json" };
import slacks from "./slacks.json" with { type: "json" };
import smile from "./smile.json" with { type: "json" };
import snoot from "./snoot.json" with { type: "json" };
import spine from "./spine.json" with { type: "json" };
import spore from "./spore.json" with { type: "json" };
import sprat from "./sprat.json" with { type: "json" };
import stack from "./stack.json" with { type: "json" };
import standee from "./standee.json" with { type: "json" };
import statik from "./static.json" with { type: "json" };
import stool from "./stool.json" with { type: "json" };
import telly from "./telly.json" with { type: "json" };
import tooth from "./tooth.json" with { type: "json" };
import topper from "./topper.json" with { type: "json" };
import torus from "./torus.json" with { type: "json" };
import totem from "./totem.json" with { type: "json" };
import tri from "./tri.json" with { type: "json" };
import vigil from "./vigil.json" with { type: "json" };
import voxie from "./voxie.json" with { type: "json" };
import watt from "./watt.json" with { type: "json" };
import whim from "./whim.json" with { type: "json" };
import whorl from "./whorl.json" with { type: "json" };
import wick from "./wick.json" with { type: "json" };
import wyrm from "./wyrm.json" with { type: "json" };
import zag from "./zag.json" with { type: "json" };

/**
 * As written, in the order the list shows them: the odd ways of being drawn first (scribbles, letters, swarms,
 * sprites, cut-outs, voxels, tumbling parts), then the first figures, the odd ones first.
 */
const WRITTEN: unknown[] = [
  scrawl, twirl, tangle, ravel, scuff, boing, jot, spira, grump, flurry,
  typo, kao, glaze, slash, cipher, semi, babel, eek, prompt, huh,
  cumulus, slosh, fount, squall, bead, fluff,
  tress, specs, puff, pony, nosey, whisk, twin, brow, brim, lobe,
  midge, holo, visor, relay, maw, wen, froth, gup, spout, brine,
  murmur, atom, pip, voxie, gyro, cutout, bust, ember, inky, regent, ace, ixion,
  saguaro, ahem, jar, scarab, badum, juggle, sconce, banner, kreisel, servo, beard, lantern,
  shack, bellow, lint, skip, cachet, luck, slab, chalk, lum, snoot, dancer, mala,
  spine, digit, nag, spore, diorama, neve, sprat, doodle, obol, stack, drip, ogle,
  stool, effigy, orrery, tooth, envoy, pappus, torus, eyeful, pilchard, vigil, gent, plumb,
  whim, glitch, quasar, whorl, glyph, queen, wyrm, grin, gob, blot, tri, mask,
  noodle, statik, peeps, palm, watt, ooo, slacks, zag, iris, totem, burr, topper,
  prism, telly, bit, pawn, standee, kite, smile, lub, mitt, crawl, wick, kettle,
  nimbus, cap, pear, blub, kid,
];

/** Every figure by its name, which is its reference. Clamped once, as any document is. */
export const FIGURES: Record<string, CreatureDoc> = Object.fromEntries(WRITTEN.map((raw) => {
  const { doc } = clampCreature(raw);
  return [doc.id, doc];
}));
