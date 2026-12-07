// The world's page (plan/35-world.md). One canvas, one panel. Each part is a file with an init; this is the order
// they come up in, and the little that belongs to none of them: reading what the world is, and drawing its opening frame.
import { getMeta, inEgg, own, tellEgg, token } from "./api.ts";
import { createStage } from "./scene.ts";
import { init as away } from "./away.ts";
import { init as bubbles } from "./bubbles.ts";
import { init as chat } from "./chat.ts";
import { init as decor } from "./decor.ts";
import { init as figures } from "./figure.ts";
import { init as games } from "./games.ts";
import { init as guest } from "./guest.ts";
import { init as inspector } from "./inspector.ts";
import { init as keys } from "./keys.ts";
import { init as land } from "./land.ts";
import { init as live } from "./live.ts";
import { init as net } from "./net.ts";
import { init as panel } from "./panel.ts";
import { init as people } from "./people.ts";
import { init as person } from "./person.ts";
import { init as picking } from "./picking.ts";
import { init as plazas } from "./plazas.ts";
import { init as player } from "./player.ts";
import { init as searching } from "./search.ts";
import { init as sharePanel } from "./share-panel.ts";
import { init as shares } from "./shares.ts";
import { init as sight, watch as sightWatch } from "./sight.ts";
import { init as sims } from "./sims.ts";
import { init as near } from "./near.ts";
import { init as talk } from "./talk.ts";
import { init as travel } from "./travel.ts";
import { init as visitors } from "./visitors.ts";
import { awaitEntry } from "./own/lobby.ts";
import { init as ownBuild } from "./own/build.ts";
import { init as ownPlay } from "./own/play.ts";
import { init as ownScene } from "./own/scene.ts";
import { store, subscribe } from "./own/store.ts";
import { init as worlds } from "./own/worlds.ts";

const META_MS = 10_000;

export async function start(): Promise<void> {
  const initial = own ? await awaitEntry(own) : null;
  // Labels are drawn on a canvas, which does not wait for a font: have it first.
  await Promise.allSettled([document.fonts.load('800 72px "Geist Variable"'), document.fonts.load('27px "Instrument Serif"')]);
  const { ctx, draw } = await createStage(document.querySelector<HTMLCanvasElement>("#world")!, document.querySelector<HTMLElement>("#ui")!, { inEgg, token, own });
  if (own) document.body.dataset.own = own;
  if (inEgg) document.body.dataset.inEgg = "";
  // For looking into a running page while it is being worked on: /world?debug
  if (new URLSearchParams(location.search).has("debug")) (window as unknown as { world: unknown }).world = ctx;
  // Whoever offers something to the others comes up before whoever uses it. A world of someone's own has the same
  // person, talk and sharing, and its own scene, building and play in place of the standing world.
  const shared = [sight, figures, bubbles, sims, decor, land, plazas, player, travel, picking, panel, net, people, person, visitors, talk, chat, near, guest, searching, inspector, shares, sharePanel, live, worlds, games, keys, away, sightWatch];
  const ownWorld = [sight, figures, bubbles, sims, (ctx: Parameters<typeof ownScene>[0]) => ownScene(ctx, initial!), player, travel, picking, panel, net, people, person, talk, chat, near, guest, shares, sharePanel, live, ownPlay, ownBuild, worlds, games, keys, away, sightWatch];
  await Promise.all((own ? ownWorld : shared).map((init) => init(ctx)));

  if (!own) {
    const readMeta = async (): Promise<void> => {
      const meta = await getMeta();
      ctx.meta = meta;
      ctx.emit("meta", meta);
    };
    await readMeta();
    const { x, z } = ctx.me.pos;
    await ctx.use.land.load(x, z);
    // The first map can put the person beside a pillar in another cell.
    if (ctx.me.pos.x !== x || ctx.me.pos.z !== z) await ctx.use.land.load(ctx.me.pos.x, ctx.me.pos.z);
    setInterval(() => void readMeta().catch(() => undefined), META_MS);
  }
  draw();
  tellEgg({ type: "egg:world-ready" });
  // Opal lays its Posts control over the window's bottom left, except in a private world. Said on arriving, since
  // going from one world to another is this page's own doing, and again when the owner changes who sees it.
  let closed: boolean | null = null;
  const sayVisibility = (): void => {
    const now = store.world?.visibility === "private";
    if (now === closed) return;
    closed = now;
    document.body.toggleAttribute("data-private", now);
    tellEgg({ type: "egg:world-visibility", private: now });
  };
  sayVisibility();
  subscribe((what) => { if (what === "world") sayVisibility(); });
}
