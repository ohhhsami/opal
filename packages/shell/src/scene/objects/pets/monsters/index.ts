// The Monsters pack (plan/37-creatures.md): small collectable monsters of Egg's own invention, in the manner of
// the monster-collecting games of Japan. Each is an animal with its element in some part of its body, a
// silhouette of its own, and a form for every stage, so growing is evolving.
import { bobbin } from "./bobbin.ts";
import { drakel } from "./drakel.ts";
import { embry } from "./embry.ts";
import { furlo } from "./furlo.ts";
import { hush } from "./hush.ts";
import { jabroo } from "./jabroo.ts";
import { koilo } from "./koilo.ts";
import { mellow } from "./mellow.ts";
import { moonlet } from "./moonlet.ts";
import { orbie } from "./orbie.ts";
import { pebbo } from "./pebbo.ts";
import { posy } from "./posy.ts";
import { rimo } from "./rimo.ts";
import { rivet } from "./rivet.ts";
import { snuffo } from "./snuffo.ts";
import { tidbit } from "./tidbit.ts";
import { tumtum } from "./tumtum.ts";
import { twirlo } from "./twirlo.ts";
import type { Monster } from "./types.ts";
import { yolky } from "./yolky.ts";
import { zizzo } from "./zizzo.ts";

export type { Monster, MonsterInfo } from "./types.ts";

/** The twenty lines, in the order the picker shows them: the first three are the ones to start with. */
export const MONSTERS: Record<string, Monster> = { furlo, embry, tidbit, zizzo, pebbo, rimo, twirlo, moonlet, posy, tumtum, bobbin, hush, drakel, jabroo, orbie, yolky, rivet, snuffo, mellow, koilo };
