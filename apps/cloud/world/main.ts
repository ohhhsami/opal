// The world's page (plan/35-world.md). One canvas, one panel. Each part is a file with an init; this is the order
// they come up in, and the little that belongs to none of them: reading what the world is, and lifting the loader.
import { getMeta, inEgg, own, tellEgg, token } from "./api.ts";
import { createStage } from "./scene.ts";
import { init as bubbles } from "./bubbles.ts";
import { init as chat } from "./chat.ts";
import { init as decor } from "./decor.ts";
import { init as figures } from "./figure.ts";
import { init as guest } from "./guest.ts";
import { init as inspector } from "./inspector.ts";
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
import { init as travel } from "./travel.ts";
import { init as visitors } from "./visitors.ts";
import { init as ownBuild } from "./own/build.ts";
import { init as ownPlay } from "./own/play.ts";
import { init as ownScene } from "./own/scene.ts";
import { init as worlds } from "./own/worlds.ts";

import { watchAppearance } from "./appearance.ts";

watchAppearance((dark) => { document.documentElement.dataset.eggMode = dark ? "dark" : "light"; });

const META_MS = 10_000;

async function start(): Promise<void> {
  // Labels are drawn on a canvas, which does not wait for a font: have it first.
  await Promise.race([document.fonts.load('800 72px "Geist Variable"'), new Promise((r) => setTimeout(r, 1500))]).catch(() => undefined);
  const ctx = await createStage(document.querySelector<HTMLCanvasElement>("#world")!, document.querySelector<HTMLElement>("#ui")!, { inEgg, token, own });
  if (own) document.body.dataset.own = own;
  if (inEgg) document.body.dataset.inEgg = "";
  // For looking into a running page while it is being worked on: /world?debug
  if (new URLSearchParams(location.search).has("debug")) (window as unknown as { world: unknown }).world = ctx;
  // Whoever offers something to the others comes up before whoever uses it. A world of someone's own has the same
  // person, talk and sharing, and its own scene, building and play in place of the standing world.
  const shared = [figures, bubbles, decor, land, plazas, player, travel, picking, panel, net, people, person, visitors, chat, guest, searching, inspector, shares, sharePanel, live, worlds];
  const ownWorld = [figures, bubbles, ownScene, player, travel, picking, panel, net, people, person, chat, guest, shares, sharePanel, live, ownPlay, ownBuild, worlds];
  for (const init of own ? ownWorld : shared) init(ctx);

  if (!own) {
    const readMeta = async (): Promise<void> => {
      const meta = await getMeta();
      ctx.meta = meta;
      ctx.emit("meta", meta);
    };
    try {
      await readMeta();
      await ctx.use.land.load(ctx.me.pos.x, ctx.me.pos.z);
    } catch (e) {
      ctx.toast((e as Error).message, 6000);
    }
    setInterval(() => void readMeta().catch(() => undefined), META_MS);
  }
  // A world of someone's own lifts the loader itself, when its scene is read and drawn. Who is looking at it is
  // asked of the network here, so the panel shows them as it does in the shared world.
  if (own) {
    const me = await fetch("/account/me", { headers: token ? { authorization: `Bearer ${token}` } : {} }).then((r) => r.json() as Promise<{ account: { id: string; name: string } | null }>).catch(() => ({ account: null }));
    ctx.emit("meta", { world: own, builtAt: "", bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, pillars: 0, tags: 0, things: 0, people: 0, me: me.account });
    return;
  }
  delete document.body.dataset.loading;
  tellEgg({ type: "egg:world-ready" });
}

void start();
