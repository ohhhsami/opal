import { CREAM, PINK, WHITE } from "./form.ts";
import type { Form } from "./form.ts";
import { ball, limb, paint, paintPair, pair, part } from "./sdf.ts";
import type { Part } from "./sdf.ts";

const NOSE = "#4A2A3A";

/** A small sitting body: front legs straight down, hind feet out to the sides. The legs are limbs of their own. */
const sitting = (coat: string, paw: string): Pick<Form, "gait" | "arms" | "feet"> & { body: Part[] } => ({
  body: [part(ball([0, 0.27, -0.02], [0.235, 0.27, 0.225]), coat)],
  gait: "trot",
  arms: {
    pivot: [0.11, 0.31, 0.14],
    tip: [0.11, 0.04, 0.25],
    reach: [1.75, 0.95],
    parts: [part(limb([0.11, 0.3, 0.17], [0.11, 0.07, 0.2], 0.075, 0.068), coat), part(ball([0.11, 0.04, 0.235], [0.075, 0.045, 0.09]), paw, 0.03)],
  },
  feet: {
    pivot: [0.2, 0.17, 0],
    haunch: [0.17, 0.06, -0.1],
    tip: [0.235, 0.048, 0.2],
    parts: [part(ball([0.19, 0.14, 0.01], [0.085, 0.12, 0.12]), coat), part(ball([0.235, 0.048, 0.09], [0.08, 0.052, 0.135]), coat, 0.04)],
  },
});

const puppy = (): Form => {
  const coat = "#F9C97C";
  const ear = "#B5672F";
  const { body, ...legs } = sitting(coat, CREAM);
  return {
    ...legs,
    parts: body,
    head: {
      pivot: [0, 0.45, 0],
      parts: [
        part(ball([0, 0.66, 0.05], [0.33, 0.29, 0.29]), coat, 0.06),
        part(ball([0, 0.585, 0.31], [0.135, 0.095, 0.1]), CREAM, 0.045),
        part(ball([0, 0.625, 0.405], [0.046, 0.032, 0.03]), NOSE, 0.006),
        pair(ball([0.325, 0.66, 0.01], [0.08, 0.2, 0.125], [0, 0, -0.22]), ear, 0.035),
      ],
    },
    paints: [
      paint(ball([0, 0.29, 0.19], [0.13, 0.19, 0.1]), CREAM, 0.04),
      paint(ball([0.15, 0.7, 0.27], [0.105, 0.12, 0.1]), ear, 0.015),
      paintPair(ball([0.235, 0.05, 0.19], 0.06), CREAM, 0.02),
      paintPair(ball([0.24, 0.57, 0.22], 0.055), PINK, 0.03),
    ],
    eyes: { x: 0.145, y: 0.69, r: 0.046 },
    mouth: 0.555,
    tail: { pivot: [0, 0.16, -0.2], parts: [part(limb([0, 0, 0], [0, 0.24, -0.1], 0.055, 0.032), coat)], paints: [], speed: 11, swing: 0.5 },
    wing: { at: [0.16, 0.42, -0.14] },
    neck: 0.45,
    top: 0.95,
  };
};

const kitten = (): Form => {
  const coat = "#FF9F45";
  const stripe = "#E86A1F";
  const { body, ...legs } = sitting(coat, CREAM);
  return {
    ...legs,
    parts: body,
    head: {
      pivot: [0, 0.45, 0],
      parts: [
        part(ball([0, 0.65, 0.04], [0.34, 0.28, 0.29]), coat, 0.06),
        pair(limb([0.2, 0.84, 0.02], [0.3, 1.05, 0], 0.115, 0.025), coat, 0.045),
        pair(ball([0.047, 0.585, 0.3], [0.062, 0.046, 0.05]), CREAM, 0.03),
        part(ball([0, 0.613, 0.338], [0.023, 0.016, 0.015]), "#FF7F96", 0.005),
      ],
    },
    paints: [
      paint(ball([0, 0.3, 0.19], [0.12, 0.17, 0.1]), CREAM, 0.04),
      paintPair(ball([0.255, 0.93, 0.085], [0.05, 0.085, 0.045], [0, 0, -0.4]), PINK, 0.012),
      paint(ball([0, 0.94, 0.13], [0.019, 0.09, 0.12]), stripe, 0.008),
      paintPair(ball([0.085, 0.93, 0.11], [0.017, 0.08, 0.11], [0, 0, -0.3]), stripe, 0.008),
      paintPair(ball([0.34, 0.6, 0.1], [0.06, 0.016, 0.1]), stripe, 0.008),
      paintPair(ball([0.24, 0.57, 0.22], 0.052), PINK, 0.03),
    ],
    eyes: { x: 0.15, y: 0.68, r: 0.05 },
    mouth: 0.565,
    tail: {
      pivot: [0, 0.1, -0.2],
      parts: [
        part(limb([0, 0, 0], [0.13, 0.03, -0.12], 0.05, 0.048), coat),
        part(limb([0.13, 0.03, -0.12], [0.23, 0.2, -0.13], 0.048, 0.045), coat, 0.04),
        part(limb([0.23, 0.2, -0.13], [0.17, 0.37, -0.08], 0.045, 0.04), coat, 0.04),
      ],
      paints: [paint(ball([0.17, 0.39, -0.08], 0.07), CREAM, 0.02), paint(ball([0.22, 0.14, -0.13], [0.07, 0.02, 0.07]), stripe, 0.008), paint(ball([0.23, 0.25, -0.13], [0.07, 0.02, 0.07]), stripe, 0.008)],
      speed: 2.2,
      swing: 0.22,
    },
    wing: { at: [0.16, 0.42, -0.14] },
    neck: 0.45,
    top: 0.93,
  };
};

const bunny = (): Form => {
  const coat = "#FFD3E0";
  const inner = "#FF8FB1";
  return {
    parts: [
      part(ball([0, 0.27, -0.02], [0.24, 0.27, 0.23]), coat),
      part(ball([0, 0.63, 0.04], [0.32, 0.28, 0.28]), coat, 0.06),
      pair(limb([0.12, 0.84, 0], [0.18, 1.3, -0.05], 0.088, 0.062), coat, 0.04),
      pair(ball([0.045, 0.565, 0.295], [0.06, 0.045, 0.05]), WHITE, 0.03),
      part(ball([0, 0.593, 0.332], [0.022, 0.016, 0.015]), inner, 0.005),
      part(ball([0, 0.2, -0.26], 0.09), WHITE, 0.03),
    ],
    gait: "hop",
    arms: { pivot: [0.18, 0.37, 0.11], tip: [0.1, 0.32, 0.25], reach: [1.25, 1.15], parts: [part(limb([0.18, 0.36, 0.12], [0.1, 0.32, 0.23], 0.06, 0.055), coat)] },
    feet: { pivot: [0.15, 0.15, 0], tip: [0.14, 0.045, 0.26], parts: [part(ball([0.15, 0.12, 0.02], [0.08, 0.1, 0.1]), coat), part(ball([0.14, 0.045, 0.13], [0.085, 0.05, 0.155]), WHITE, 0.04)] },
    paints: [
      paintPair(ball([0.155, 1.09, 0.045], [0.036, 0.18, 0.04], [0, 0, -0.12]), inner, 0.012),
      paint(ball([0, 0.27, 0.2], [0.13, 0.17, 0.1]), WHITE, 0.04),
      paintPair(ball([0.23, 0.55, 0.21], 0.055), PINK, 0.03),
    ],
    eyes: { x: 0.14, y: 0.66, r: 0.046 },
    mouth: 0.545,
    wing: { at: [0.16, 0.42, -0.14] },
    neck: 0.45,
    top: 0.91,
  };
};

const hamster = (): Form => {
  const coat = "#FFB45C";
  const hand = "#FFB3BF";
  return {
    parts: [
      part(ball([0, 0.33, 0], [0.33, 0.33, 0.3]), coat),
      part(ball([0, 0.61, 0.04], [0.33, 0.275, 0.285]), coat, 0.14),
      pair(ball([0.2, 0.5, 0.16], [0.14, 0.12, 0.12]), coat, 0.08),
      pair(ball([0.24, 0.86, 0], [0.09, 0.09, 0.042]), coat, 0.03),
      part(ball([0, 0.592, 0.336], [0.023, 0.017, 0.016]), "#FF7F96", 0.005),
      part(ball([0, 0.16, -0.29], 0.045), coat, 0.03),
    ],
    gait: "scurry",
    // Little arms folded in front, each ending in a flat paw: a form of its own, not a bump.
    arms: {
      pivot: [0.2, 0.47, 0.19],
      tip: [0.085, 0.4, 0.31],
      reach: [1.1, 1.2],
      parts: [part(limb([0.19, 0.47, 0.2], [0.1, 0.41, 0.285], 0.05, 0.032), coat), part(ball([0.085, 0.4, 0.295], [0.04, 0.026, 0.03], [0.3, 0, 0.35]), hand, 0.012)],
    },
    feet: { pivot: [0.15, 0.1, 0.06], tip: [0.15, 0.03, 0.22], parts: [part(ball([0.15, 0.03, 0.14], [0.072, 0.035, 0.095]), hand)] },
    paints: [
      paint(ball([0, 0.38, 0.27], [0.27, 0.3, 0.2]), WHITE, 0.02),
      paintPair(ball([0.24, 0.86, 0.035], [0.05, 0.05, 0.03]), PINK, 0.012),
      paintPair(ball([0.23, 0.53, 0.25], 0.055), PINK, 0.03),
    ],
    eyes: { x: 0.13, y: 0.67, r: 0.041 },
    mouth: 0.55,
    wing: { at: [0.22, 0.45, -0.14] },
    top: 0.88,
  };
};

const fox = (): Form => {
  const coat = "#FF7A2E";
  const sock = "#6B2E1F";
  const { body, ...legs } = sitting(coat, sock);
  return {
    ...legs,
    parts: body,
    head: {
      pivot: [0, 0.45, 0],
      parts: [
        part(ball([0, 0.64, 0.04], [0.33, 0.27, 0.28]), coat, 0.06),
        pair(limb([0.26, 0.58, 0.08], [0.41, 0.53, 0.03], 0.09, 0.02), coat, 0.06),
        part(limb([0, 0.585, 0.25], [0, 0.565, 0.41], 0.1, 0.042), CREAM, 0.045),
        part(ball([0, 0.588, 0.452], [0.032, 0.025, 0.023]), NOSE, 0.006),
        pair(limb([0.2, 0.83, 0], [0.31, 1.1, -0.02], 0.125, 0.025), coat, 0.045),
      ],
    },
    paints: [
      paintPair(ball([0.32, 1.1, -0.02], 0.1), sock, 0.012),
      paintPair(ball([0.26, 0.93, 0.07], [0.055, 0.1, 0.045], [0, 0, -0.38]), CREAM, 0.012),
      paintPair(ball([0.17, 0.53, 0.22], [0.2, 0.1, 0.16]), CREAM, 0.015),
      paint(ball([0, 0.31, 0.19], [0.13, 0.17, 0.1]), CREAM, 0.03),
      paintPair(ball([0.235, 0.03, 0.14], [0.1, 0.06, 0.1]), sock, 0.015),
    ],
    eyes: { x: 0.145, y: 0.685, r: 0.044 },
    mouth: 0.535,
    tail: {
      pivot: [0, 0.14, -0.18],
      parts: [part(limb([0, 0, 0], [0.16, 0.12, -0.14], 0.07, 0.13), coat), part(limb([0.16, 0.12, -0.14], [0.2, 0.36, -0.12], 0.13, 0.05), coat, 0.08)],
      paints: [paint(ball([0.2, 0.4, -0.12], 0.13), CREAM, 0.02)],
      speed: 1.8,
      swing: 0.16,
    },
    wing: { at: [0.16, 0.42, -0.14] },
    neck: 0.45,
    top: 0.91,
  };
};

export const PETS = { puppy, kitten, bunny, hamster, fox };
