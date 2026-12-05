import { describe, expect, it } from "vitest";
import type { OwnWorld } from "@egg/schema/own-world";
import { entry, changeMember } from "../src/own/admission.ts";
import { emptyScene } from "../src/own/normalise.ts";
import { mergeScene } from "../world/own/merge.ts";

const ada = { id: "a", name: "ada" };
const bo = { id: "b", name: "bo" };
const world: OwnWorld = {
  id: "aaaaaaaaaaaaaaaa", name: "Studio", about: "", owner: ada, editors: [], visibility: "private",
  kind: "room", size: "small", width: 40, length: 30, height: 20, scenes: [], start: "main", createdAt: "", updatedAt: "",
};

describe("private multiplayer admission", () => {
  it("keeps link visits for existing worlds and gates approval by signed-in identity", () => {
    expect(entry(world, null)).toBe("enter");
    const locked = { ...world, approval: true };
    expect(entry(locked, null)).toBe("sign-in");
    expect(entry(locked, ada)).toBe("enter");
    expect(entry(locked, bo)).toBe("ask");
    expect(entry(locked, bo, ["bo"])).toBe("waiting");
    for (const access of ["play", "edit"] as const) {
      const granted = { ...locked, ...changeMember(locked, { name: bo.name, access }) };
      expect(entry(granted, bo)).toBe("enter");
      expect(granted.editors.includes("bo")).toBe(access === "edit");
      expect(entry(granted, null)).toBe("sign-in");
      expect(entry({ ...granted, ...changeMember(granted, { name: bo.name, access: "remove" }) }, bo)).toBe("ask");
    }
  });
});

describe("two builders on one revision", () => {
  const base = emptyScene("room", 40, 30);
  it("keeps independent additions, a deletion, settings and different properties of one object", () => {
    const local = structuredClone(base), remote = structuredClone(base);
    local.blocks.push({ ...structuredClone(base.blocks[0]!), id: "local" });
    remote.blocks.push({ ...structuredClone(base.blocks[0]!), id: "remote" });
    local.spawns = [];
    local.blocks[0]!.material.color = "#ffaa88";
    remote.blocks[0]!.material.glow = 1;
    local.settings.sky = "night";
    remote.settings.light = "dim";
    const { scene, conflict } = mergeScene(base, local, remote);
    expect(conflict).toBe(false);
    expect(scene.blocks.map(b => b.id)).toEqual(["floor", "remote", "local"]);
    expect(scene.blocks[0]!.material).toMatchObject({ color: "#ffaa88", glow: 1 });
    expect(scene.spawns).toEqual([]);
    expect(scene.settings).toMatchObject({ sky: "night", light: "dim" });
    scene.blocks[0]!.material.glow = 8;
    expect(remote.blocks[0]!.material.glow).toBe(1);
  });
  it("keeps the received revision independent of subsequent local edits", () => {
    const incoming = structuredClone(base);
    incoming.settings.gravity = -10;
    const { scene } = mergeScene(base, base, incoming);
    scene.settings.gravity = -20;
    expect(incoming.settings.gravity).toBe(-10);
  });
  it("keeps the saved value on collisions and does not resurrect a remotely deleted object", () => {
    const local = structuredClone(base), remote = structuredClone(base);
    local.blocks[0]!.hidden = true;
    remote.blocks = [];
    local.settings.sky = "night";
    remote.settings.sky = "sunset";
    local.settings.gravity = -12;
    const { scene, conflict } = mergeScene(base, local, remote);
    expect(conflict).toBe(true);
    expect(scene.blocks).toEqual([]);
    expect(scene.settings).toMatchObject({ sky: "sunset", gravity: -12 });
  });
});
