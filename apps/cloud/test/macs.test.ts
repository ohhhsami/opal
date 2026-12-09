import { describe, expect, it } from "vitest";
import { chooseMac, chosenMac, mayTake, pickMac } from "../src/channels/macs.ts";
import { migrateChannels } from "../src/store/channels.ts";
import { memoryDb } from "./db.ts";

describe("which Mac a chat message goes to", () => {
  const open = [{ socket: "a-old", mac: "a", at: 1 }, { socket: "b", mac: "b", at: 2 }, { socket: "a-new", mac: "a", at: 3 }, { socket: "old-copy", mac: null, at: 4 }];

  it("goes to the Mac the owner used last, on its newest socket", () => {
    expect(pickMac(open, "a")?.socket).toBe("a-new");
    expect(pickMac(open, "b")?.socket).toBe("b");
  });

  it("goes to the newest socket when that Mac is away or none was used", () => {
    expect(pickMac(open, "c")?.socket).toBe("old-copy");
    expect(pickMac(open, null)?.socket).toBe("old-copy");
    expect(pickMac([], "a")).toBeNull();
  });

  it("lets only the picked Mac take a proposal, unless none is picked or it names no Mac", () => {
    expect(mayTake(pickMac(open, "a"), "a")).toBe(true);
    expect(mayTake(pickMac(open, "a"), "b")).toBe(false);
    expect(mayTake(pickMac(open, null), "b")).toBe(true);
    expect(mayTake(null, "b")).toBe(true);
  });

  it("keeps the Mac the owner used last", () => {
    const sql = memoryDb();
    migrateChannels(sql);
    expect(chosenMac(sql)).toBeNull();
    chooseMac(sql, "a");
    chooseMac(sql, null);
    expect(chosenMac(sql)).toBe("a");
    chooseMac(sql, "b");
    expect(chosenMac(sql)).toBe("b");
  });
});
