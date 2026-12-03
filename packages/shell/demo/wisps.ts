// Every fitted cursor beside the picture it was fitted from, for looking over (plan/17-conversation.md, the
// cursor): a new figure is not finished until its cursor reads as it. ?only=a,b names them; ?size=150 the cell.
// The balls are drawn as plain discs, not as the cursor's shader runs them together, so this shows where they
// are and in what colour, which is what a fit gets wrong. Sets `__done` and `__report` for a script that waits.
import { fit } from "../../../apps/web/src/wisp/fit.ts";
import { creatureFront } from "../src/creature-front.ts";
import { FIGURES } from "../src/scene/objects/pets/figures/index.ts";
import { MONSTERS } from "../src/scene/objects/pets/monsters/index.ts";

const q = new URLSearchParams(location.search);
const only = q.get("only")?.split(",");
const S = Number(q.get("size") ?? 128);
const names = [...Object.keys(MONSTERS), ...Object.keys(FIGURES)].filter((n) => !only || only.includes(n));
const out = document.getElementById("out")!;
const report: { name: string; balls: number; eyes: boolean }[] = [];
for (const name of names) {
  const front = await creatureFront(name, 128);
  const f = fit(front);
  const cell = document.createElement("div");
  cell.style.cssText = `width:${S * 2 + 6}px;margin:2px`;
  const seen = document.createElement("canvas");
  seen.width = seen.height = 128;
  seen.style.cssText = `width:${S}px;height:${S}px`;
  seen.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(front.rgba), 128, 128), 0, 0);
  const fitted = document.createElement("canvas");
  fitted.width = fitted.height = S * 2;
  fitted.style.cssText = `width:${S}px;height:${S}px`;
  const g = fitted.getContext("2d")!;
  const to = (v: number): number => (v + 1) * S;
  const disc = (x: number, y: number, r: number, c: string): void => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(to(x), to(y), r * S, 0, Math.PI * 2);
    g.fill();
  };
  if (f) {
    for (const b of f.balls.filter((b) => !b.over)) disc(b.x, b.y, b.r * 1.12, b.c);
    for (const b of f.balls.filter((b) => b.over)) disc(b.x, b.y, b.r, b.c);
    const face = f.balls[0]!;
    if (f.eye) for (const side of [-1, 1]) disc(face.x + side * f.eye[0] * face.r, face.y + f.eye[1] * face.r, f.eye[2] * face.r, "#1a1030");
  }
  const label = document.createElement("div");
  label.textContent = `${name} ${f ? f.balls.length : "none"}${f?.eye ? " eyes" : ""}`;
  cell.append(seen, fitted, label);
  out.append(cell);
  report.push({ name, balls: f?.balls.length ?? 0, eyes: !!f?.eye });
}
Object.assign(window, { __report: report, __done: true });
