import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { createDwell, createSnapper, nearestTarget, rectDistance } from "../src/core/snap.ts";
import type { TargetRect } from "../src/types.ts";

const rect = (ref: string, left: number, top: number, width: number, height: number): TargetRect => ({
  ref,
  kind: "field",
  label: ref,
  left,
  top,
  width,
  height,
});

// Two fields side by side with an 8 px gap, inside one card.
const a = rect("a", 100, 100, 200, 40);
const b = rect("b", 308, 100, 200, 40);
const card = rect("card", 60, 60, 500, 300);
const far = rect("far", 1200, 700, 100, 40);

describe("distance to a target", () => {
  it("is zero inside and measured to the nearest edge outside", () => {
    expect(rectDistance(a, { x: 150, y: 120 })).toBe(0);
    expect(rectDistance(a, { x: 90, y: 120 })).toBe(10);
    expect(rectDistance(a, { x: 303, y: 144 })).toBe(5);
  });
});

describe("nearest target", () => {
  it("takes the nearest within the radius, and nothing beyond it", () => {
    expect(nearestTarget({ x: 90, y: 120 }, [a, b], 56)?.ref).toBe("a");
    expect(nearestTarget({ x: 30, y: 120 }, [a, b], 56)).toBeNull();
  });

  it("prefers the smallest target under the pointer", () => {
    expect(nearestTarget({ x: 150, y: 120 }, [card, a, b], 56)?.ref).toBe("a");
    expect(nearestTarget({ x: 150, y: 300 }, [card, a, b], 56)?.ref).toBe("card");
  });
});

describe("snapping with hysteresis", () => {
  it("does not flicker between neighbours when the pointer wobbles on the border", () => {
    const snapper = createSnapper();
    const changes: (string | null)[] = [];
    snapper.update({ x: 250, y: 120 }, [a, b], 0);
    for (let i = 0; i < 200; i++) {
      // Wobble 14 px either side of the gap between a and b.
      const x = 304 + Math.sin(i * 1.7) * 14;
      const r = snapper.update({ x, y: 120 }, [a, b], 33 * (i + 1));
      if (r.attachedChanged) changes.push(r.attached ? r.attached.ref : null);
    }
    expect(changes).toEqual([]);
  });

  it("switches once the hand has clearly moved to the neighbour, and does not switch back", () => {
    const snapper = createSnapper();
    const seen: string[] = [];
    let t = 0;
    const at = (x: number) => {
      const r = snapper.update({ x, y: 120 }, [a, b], (t += 33));
      if (r.attachedChanged && r.attached) seen.push(r.attached.ref);
    };
    for (let x = 200; x <= 420; x += 4) at(x);
    for (let i = 0; i < 100; i++) at(330 + Math.sin(i * 2.1) * 20);
    expect(seen).toEqual(["a", "b"]);
  });

  it("needs the pointer to be clearly nearer the other target", () => {
    const snapper = createSnapper();
    snapper.update({ x: 250, y: 120 }, [a, b], 0);
    // 10 px into b is 18 px from a: inside the 24 px margin.
    expect(snapper.update({ x: 318, y: 120 }, [a, b], 33).attached?.ref).toBe("a");
    expect(snapper.update({ x: 334, y: 120 }, [a, b], 66).attached?.ref).toBe("b");
  });

  it("does not flicker between targets that are far apart", () => {
    const left = rect("left", 100, 100, 100, 40);
    const right = rect("right", 290, 100, 100, 40);
    const snapper = createSnapper();
    const changes: string[] = [];
    snapper.update({ x: 190, y: 120 }, [left, right], 0);
    for (let i = 0; i < 200; i++) {
      // Wobble about the midpoint of the 90 px gap.
      const r = snapper.update({ x: 245 + Math.sin(i * 1.3) * 10, y: 120 }, [left, right], 33 * (i + 1));
      if (r.attachedChanged) changes.push(String(r.attached?.ref));
    }
    expect(changes).toEqual([]);
  });

  it("moves from a card to a field inside it, and back out", () => {
    const snapper = createSnapper();
    const all = [card, a, b];
    expect(snapper.update({ x: 150, y: 300 }, all, 0).attached?.ref).toBe("card");
    // Just over the field's edge is not enough.
    expect(snapper.update({ x: 150, y: 137 }, all, 33).attached?.ref).toBe("card");
    expect(snapper.update({ x: 150, y: 122 }, all, 66).attached?.ref).toBe("a");
    // Just outside the field is not enough to leave it.
    expect(snapper.update({ x: 150, y: 150 }, all, 99).attached?.ref).toBe("a");
    expect(snapper.update({ x: 150, y: 200 }, all, 132).attached?.ref).toBe("card");
  });

  it("holds on a little past the radius, then lets go", () => {
    const snapper = createSnapper();
    snapper.update({ x: 110, y: 120 }, [a], 0);
    const edge = HANDS.snapRadiusPx + HANDS.snapHysteresisPx;
    expect(snapper.update({ x: 100 - edge + 1, y: 120 }, [a], 33).attached?.ref).toBe("a");
    expect(snapper.update({ x: 100 - edge - 1, y: 120 }, [a], 66).attached).toBeNull();
    // Coming back, it has to be within the radius again.
    expect(snapper.update({ x: 100 - edge + 1, y: 120 }, [a], 99).attached).toBeNull();
    expect(snapper.update({ x: 100 - HANDS.snapRadiusPx + 1, y: 120 }, [a], 132).attached?.ref).toBe("a");
  });

  it("lets go when the pointer hides or the target goes away", () => {
    const snapper = createSnapper();
    snapper.update({ x: 150, y: 120 }, [a], 0);
    expect(snapper.update(null, [a], 33).attached).toBeNull();
    snapper.update({ x: 150, y: 120 }, [a], 66);
    expect(snapper.update({ x: 150, y: 120 }, [far], 99).attached).toBeNull();
  });

  it("follows a target whose rect moves", () => {
    const snapper = createSnapper();
    snapper.update({ x: 150, y: 120 }, [a, b], 0);
    const moved = { ...a, left: 130 };
    expect(snapper.update({ x: 150, y: 120 }, [moved, b], 33).attached).toBe(moved);
  });
});

describe("stability delay", () => {
  it("reports a target only after 250 ms attached", () => {
    const snapper = createSnapper();
    const p = { x: 150, y: 120 };
    const first = snapper.update(p, [a, b], 1000);
    expect(first.attachedChanged).toBe(true);
    expect(first.stableChanged).toBe(false);
    expect(first.stable).toBeNull();
    expect(snapper.update(p, [a, b], 1249).stableChanged).toBe(false);
    const done = snapper.update(p, [a, b], 1250);
    expect(done.stableChanged).toBe(true);
    expect(done.stable?.ref).toBe("a");
    expect(snapper.update(p, [a, b], 1300).stableChanged).toBe(false);
  });

  it("does not report a target the pointer only passes over", () => {
    const snapper = createSnapper();
    const stable: (string | null)[] = [];
    const step = (x: number, t: number) => {
      const r = snapper.update({ x, y: 120 }, [a, b], t);
      if (r.stableChanged) stable.push(r.stable ? r.stable.ref : null);
    };
    for (let t = 0; t <= 200; t += 33) step(150, t); // on a for 200 ms
    for (let t = 233; t <= 900; t += 33) step(400, t); // then on b
    expect(stable).toEqual(["b"]);
  });

  it("reports letting go after the same delay", () => {
    const snapper = createSnapper();
    snapper.update({ x: 150, y: 120 }, [a], 0);
    snapper.update({ x: 150, y: 120 }, [a], 300);
    expect(snapper.update(null, [a], 400).stable?.ref).toBe("a");
    const gone = snapper.update(null, [a], 650);
    expect(gone.stableChanged).toBe(true);
    expect(gone.stable).toBeNull();
  });
});

describe("dwell", () => {
  it("fires once after 600 ms on one target", () => {
    const dwell = createDwell();
    const p = { x: 150, y: 120 };
    const fired: number[] = [];
    for (let t = 0; t <= 2000; t += 20) if (dwell.update("a", p, t, true)) fired.push(t);
    expect(fired).toEqual([600]);
  });

  it("starts again on a new target", () => {
    const dwell = createDwell();
    const p = { x: 150, y: 120 };
    const fired: string[] = [];
    for (let t = 0; t <= 700; t += 20) if (dwell.update("a", p, t, true)) fired.push("a");
    for (let t = 720; t <= 1500; t += 20) if (dwell.update("b", p, t, true)) fired.push("b");
    expect(fired).toEqual(["a", "b"]);
  });

  it("waits while the pointer is still travelling", () => {
    const dwell = createDwell();
    let fired = false;
    for (let t = 0; t <= 2000; t += 20) fired ||= dwell.update("card", { x: 100 + t, y: 120 }, t, true);
    expect(fired).toBe(false);
  });

  it("does not count while speech is active or the hand is not pointing", () => {
    const dwell = createDwell();
    const p = { x: 150, y: 120 };
    let firedAt = -1;
    for (let t = 0; t <= 2000 && firedAt < 0; t += 20) if (dwell.update("a", p, t, t >= 1000)) firedAt = t;
    // Last blocked at 980 ms, so 600 ms of rest ends at 1580.
    expect(firedAt).toBe(1580);
  });
});
