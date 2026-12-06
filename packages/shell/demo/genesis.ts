// The scene behind setup, alone (plan/48-onboarding.md). `?s=2.5` begins there, keys 0 to 4 travel to a moment,
// `?webgl` uses the older path, `?stars=200000` draws fewer, `?shift=220` moves the subject aside, `?still` is
// reduced motion. `f` finishes. `c`, `m`, `a` and `b` have Opal act out the clock, chat apps, apps and buying. The scene is on `window.genesis` for checks.
import { mountGenesis } from "../src/genesis/index.ts";

const q = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const genesis = await mountGenesis(canvas, {
  palette: ["#4a5cf0", "#a34af0", "#4ab8f0", "#f04ac4"],
  start: Number(q.get("s") ?? 0),
  forceWebGL: q.has("webgl"),
  reduced: q.has("still"),
  ...(q.has("stars") ? { stars: Number(q.get("stars")) } : {}),
});
if (q.has("shift")) genesis.shift(Number(q.get("shift")));
if (q.has("level")) genesis.level(Number(q.get("level")));
addEventListener("keydown", (e) => {
  if (e.key >= "0" && e.key <= "4") genesis.set(Number(e.key));
  if (e.key === "f") void genesis.finish();
  const act = ({ c: "clock", m: "chat", a: "apps", b: "buy" } as const)[e.key];
  if (act) genesis.show(act);
});
(window as unknown as { genesis: typeof genesis }).genesis = genesis;
