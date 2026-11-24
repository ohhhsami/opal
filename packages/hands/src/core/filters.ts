// Signal filters: one-euro (Casiez et al.) and a median of three.

export type OneEuroParams = { minCutoff: number; beta: number; dCutoff: number };
export type OneEuro = { filter(x: number, tMs: number): number; reset(): void };

function alpha(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}

export function createOneEuro(p: OneEuroParams): OneEuro {
  let has = false;
  let xPrev = 0;
  let dxPrev = 0;
  let tPrev = 0;
  return {
    filter(x, tMs) {
      if (!has) {
        has = true;
        xPrev = x;
        dxPrev = 0;
        tPrev = tMs;
        return x;
      }
      const dt = (tMs - tPrev) / 1000;
      if (dt <= 0) return xPrev;
      const dx = (x - xPrev) / dt;
      const aD = alpha(p.dCutoff, dt);
      const dxHat = dxPrev + aD * (dx - dxPrev);
      const a = alpha(p.minCutoff + p.beta * Math.abs(dxHat), dt);
      xPrev = xPrev + a * (x - xPrev);
      dxPrev = dxHat;
      tPrev = tMs;
      return xPrev;
    },
    reset() {
      has = false;
    },
  };
}

export type Median3 = { push(x: number): number; reset(): void };

export function createMedian3(): Median3 {
  let buf: number[] = [];
  return {
    push(x) {
      buf.push(x);
      if (buf.length > 3) buf.shift();
      if (buf.length < 3) return x;
      const [a, b, c] = buf;
      return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
    },
    reset() {
      buf = [];
    },
  };
}
