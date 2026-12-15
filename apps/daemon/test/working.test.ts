// A computer in the cloud shown at work must not be shown so for ever once it can no longer be read.
import { describe, expect, it } from "vitest";
import { WorkingComputers } from "../src/cloud/working.ts";
import type { Services } from "../src/services.ts";

function world(state: () => Promise<{ status: string }>) {
  const told: unknown[] = [];
  const s = { egg: { definition: { hatchlings: { h_prices: { id: "h_prices", job: "Watch prices" } } }, stream: { emit: (e: unknown) => told.push(e) } }, cloud: { helperState: state } } as unknown as Services;
  return { working: new WorkingComputers(s), told };
}

describe("a computer thought to be at work", () => {
  it("is dropped after two minutes of looks that get no answer", async () => {
    const { working } = world(() => Promise.reject(new Error("offline")));
    working.started("h_prices");
    try {
      for (let i = 0; i < 7; i++) await working.check();
      expect(working.list()).toHaveLength(1);
      await working.check();
      expect(working.list()).toHaveLength(0);
    } finally { working.stop(); }
  });

  it("stays while it answers, and one missed look is forgotten", async () => {
    let up = false;
    const { working } = world(() => (up ? Promise.resolve({ status: "running" }) : Promise.reject(new Error("offline"))));
    working.started("h_prices");
    try {
      for (let i = 0; i < 7; i++) await working.check();
      up = true;
      await working.check();
      up = false;
      for (let i = 0; i < 7; i++) await working.check();
      expect(working.list()).toHaveLength(1);
    } finally { working.stop(); }
  });
});
