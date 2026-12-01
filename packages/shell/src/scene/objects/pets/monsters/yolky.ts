// Yolky, shell: a tortoise that never quite left its egg. The newborn looks out through the crack; once it is
// out, the shell on its back is the same shell, spots and all; and the grown one carries it high, on a long neck.
import type { Form } from "../form.ts";
import { ball, limb, paint, paintPair, part, ring } from "../sdf.ts";
import type { Paint, Part } from "../sdf.ts";
import { BODY, cheeks, fourLegs, line, NOSED, shortArms, spot, stubFeet } from "./kit.ts";
import { above, both, overEdge, underEdge } from "./shapes.ts";

const YOLK = "#FFC83D";
const SHELL = "#FFF8EE";
const ROSE = "#FF8FB8";
const SKY = "#7FB8FF";
const DEEP = "#F2A100";

/** The spots of its egg, front and back. */
const dots = (y: number, r: number): Paint[] => [paint(spot(0.02, y, 0.2, r), ROSE, 0.01), paintPair(spot(0.17, y - 0.05, 0.2, r * 0.8), SKY, 0.01), paint(spot(-0.06, y + 0.02, -0.2, r), SKY, 0.01), paint(spot(0.12, y - 0.04, -0.2, r * 0.8), ROSE, 0.01)];

const baby = (): Form => ({
  // The egg itself, with a band of the one inside showing where it has cracked.
  parts: [part(ball([0, 0.37, 0], [0.275, 0.37, 0.265]), YOLK)],
  gait: "waddle",
  arms: shortArms([0.2, 0.34, 0.14], YOLK, DEEP),
  feet: stubFeet(0.11, DEEP),
  paints: [paint(underEdge(0.3, 0.035, 9), SHELL, 0.008), paint(overEdge(0.54, 0.035, 9), SHELL, 0.008), ...dots(0.66, 0.035), ...dots(0.16, 0.035), cheeks(0.17, 0.37, 0.22, 0.04)],
  eyes: { x: 0.115, y: 0.43, r: 0.048 },
  mouth: 0.35,
  wing: { at: [0.2, 0.36, -0.14] },
  top: 0.74,
});

/** Out of the egg and on four feet: a round head on a short neck, and the egg for a shell, with a rim to it. */
const tortoise = (k: number, ridge: boolean, neck = 0): Form => {
  const head = 0.44 * k + neck;
  const front = 0.33 + neck * 0.2;
  // Spots over the top of the shell, where they can be seen from every side.
  const top = (0.62 + neck * 0.33) * k;
  const marks: Paint[] = [paint(ball([0, top, -0.06], 0.07 * k), ROSE, 0.01), paintPair(ball([0.17 * k, top - 0.1 * k, 0.06], 0.055 * k), SKY, 0.01), paintPair(ball([0.15 * k, top - 0.1 * k, -0.24 * k], 0.055 * k), ROSE, 0.01), paint(ball([0, top - 0.12 * k, -0.34 * k], 0.06 * k), SKY, 0.01)];
  return {
    ...fourLegs(YOLK, DEEP, 0.17 * k, 0.2 * k, 0.14 * k, -0.24 * k, 0.07 * k),
    parts: [
      part(ball([0, 0.25 * k, -0.06], [0.25 * k, 0.15 * k, 0.31 * k]), YOLK),
      part(both(ball([0, 0.28 * k, -0.07], [0.31 * k, (0.36 + neck * 0.35) * k, 0.37 * k]), above(0.27 * k)), SHELL, 0.012),
      part(ring([0, 0.285 * k, -0.07], 0.3 * k, 0.04, [0, 0, 0]), SHELL, 0.02),
      ...(ridge ? [-0.24, -0.07, 0.1].map((z) => part(ball([0, (0.61 + neck * 0.33) * k * (z ? 0.94 : 1), z * k - 0.02], [0.05, 0.05, 0.07]), SHELL, 0.03)) : []),
    ],
    head: { pivot: [0, 0.3 * k, 0.2], parts: [part(limb([0, 0.27 * k, 0.16], [0, head - 0.05, front - 0.03], 0.1 * k, 0.12 * k), YOLK, 0.05), part(ball([0, head, front], [0.2 * k, 0.18 * k, 0.18 * k]), YOLK, 0.06)] },
    paints: [...marks, cheeks(0.14 * k, head - 0.05 * k, front + 0.12, 0.04)],
    eyes: { x: 0.105 * k, y: head + 0.035 * k, r: 0.045 },
    mouth: head - 0.07 * k,
    tail: { pivot: [0, 0.24 * k, -0.36 * k], parts: [part(limb([0, 0, 0.03], [0, -0.03, -0.1], 0.05, 0.02), YOLK)], paints: [], speed: 9, swing: 0.35 },
    wing: { at: [0.2 * k, 0.46 * k, -0.08] },
    boxes: { body: BODY, head: NOSED },
    top: Math.max(0.66 * k, head + 0.2 * k),
  };
};

export const yolky = line({ name: "Yolky", element: "shell", colour: YOLK }, baby, () => tortoise(1, false), (crowned) => tortoise(1.2, true, crowned ? 0.5 : 0.42));
