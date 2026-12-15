import { describe, expect, it, vi } from "vitest";
import { parkComputer, provisionComputer } from "../src/computer.ts";
import type { Core, Identity } from "../src/core.ts";
import { computerUsage, countComputer, dropComputer, migrateComputers, MOST_COMPUTERS } from "../src/network/computers.ts";
import { getMeta, setMeta } from "../src/store/sql.ts";
import { memoryDb, pip } from "./db.ts";

const copy = "ab".repeat(16);
const account = "a_owner";
const request = (body: unknown) => new Request("https://cloud.test", { method: "POST", body: JSON.stringify(body) });
const provision = () => request({ hatchling: pip, egg: "Home" });
const park = () => request({ egg: "Home" });

function world() {
  const sql = memoryDb(), ledger = memoryDb();
  migrateComputers(ledger);
  const object = copy + "-" + pip.id;
  const reserve = (name: string) => countComputer(ledger, account, name, MOST_COMPUTERS, new Date());
  const usage = () => computerUsage(ledger, account, copy);
  const hub = {
    modelProviders: async () => [],
    computerSlot: async (helper: string, action: string) => {
      expect(helper).toBe(pip.id);
      if (action === "reserve") return reserve(object);
      dropComputer(ledger, account, object);
      return true;
    },
  };
  const sleep = vi.fn(async () => true);
  const loop = { stop: vi.fn(async () => true) };
  const plan = async () => {};
  const core = {
    sql, object, id: pip.id, log: () => {}, hub: () => hub, env: { HUB: { getByName: () => hub } },
    identity: () => getMeta<Identity>(sql, "identity"), machine: { sleep, running: false, state: { baseImage: null, backups: [] } },
  } as unknown as Core;
  return { core, plan, loop, reserve, usage, sleep };
}

describe("shared cloud computers", () => {
  it("allows 20 across copies and makes space for the next one without deleting saved work", async () => {
    const { core, plan, loop, reserve, usage } = world();
    for (let i = 0; i < 19; i++) expect(reserve("other-h_" + i)).toBe(true);
    expect((await provisionComputer(core, provision(), plan)).ok).toBe(true);
    expect((await provisionComputer(core, provision(), plan)).ok).toBe(true);
    expect(usage()).toEqual({ used: 20, limit: 20, helpers: [pip.id] });
    expect(reserve("other-h_new")).toBe(false);
    setMeta(core.sql, "machine", { snapshot: "saved" });
    expect((await parkComputer(core, request({ egg: "Away" }), loop)).status).toBe(409);
    expect(loop.stop).not.toHaveBeenCalled();
    expect((await parkComputer(core, park(), loop)).ok).toBe(true);
    expect((await parkComputer(core, park(), loop)).ok).toBe(true);
    expect(getMeta(core.sql, "identity")).toBeNull();
    expect(getMeta(core.sql, "machine")).toEqual({ snapshot: "saved" });
    expect(usage().used).toBe(19);
    expect(reserve("other-h_new")).toBe(true);
    const full = await provisionComputer(core, provision(), plan);
    expect(full.status).toBe(403);
    expect(await full.json()).toEqual({ error: "All 20 cloud computers are in use", detail: "computer-limit" });
    expect(getMeta(core.sql, "identity")).toBeNull();
  });

  it("charges only valid assignments and never releases an existing slot for a failed update", async () => {
    const { core, plan, usage } = world();
    const fail = async () => { throw new Error("offline"); };
    expect((await provisionComputer(core, request({}), plan)).status).toBe(400);
    expect((await provisionComputer(core, request({ hatchling: { ...pip, id: "h_other" }, egg: "Home" }), plan)).status).toBe(400);
    expect(usage().used).toBe(0);
    await expect(provisionComputer(core, provision(), fail)).rejects.toThrow("offline");
    expect(usage().used).toBe(0);
    expect((await provisionComputer(core, provision(), plan)).ok).toBe(true);
    await expect(provisionComputer(core, provision(), fail)).rejects.toThrow("offline");
    expect(usage().used).toBe(1);
  });

  it("requires a successful save before release and restores the assignment on Undo", async () => {
    const { core, plan, loop, usage, sleep } = world();
    await provisionComputer(core, provision(), plan);
    sleep.mockResolvedValueOnce(false);
    expect((await parkComputer(core, park(), loop)).status).toBe(503);
    expect(usage().used).toBe(1);
    expect((await parkComputer(core, park(), loop)).ok).toBe(true);
    expect(usage().used).toBe(0);
    await provisionComputer(core, provision(), plan);
    expect(core.identity().hatchling.id).toBe(pip.id);
    expect(usage().used).toBe(1);
  });
});
