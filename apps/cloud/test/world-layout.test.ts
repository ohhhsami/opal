import { describe, expect, it } from "vitest";
import { pillarsOf, topicsAndEdges } from "../src/world/graph.ts";
import { layWorld, popularity, tierOf, type Listed } from "../src/world/layout.ts";

const now = new Date("2026-11-30T12:00:00Z");
const thing = (id: string, topics: string[], opens = 0, updatedAt = "2026-11-01T00:00:00Z"): Listed => ({ id, title: id, about: "", owner: "ada", kind: "site", together: false, updatedAt, thumb: "", topics, opens });

describe("pillars", () => {
  it("join topics that are often on the same thing, and leave the rest alone", () => {
    // More than chance would give: a topic on nearly everything joins nothing.
    const things = [thing("a", ["games", "chess"]), thing("b", ["games", "chess"]), thing("c", ["games", "chess"]), thing("e", ["games"]), ...Array.from({ length: 8 }, (_, i) => thing(`d${i}`, ["cooking"]))];
    const { topics, edges } = topicsAndEdges(things);
    expect(topics.find((t) => t.id === "games")?.count).toBe(4);
    expect(edges).toEqual([{ low: "chess", high: "games", weight: 3 }]);
    const { pillars, pillarTopics } = pillarsOf(topics, edges);
    expect(pillars).toHaveLength(2);
    const joined = pillars.find((p) => p.tagCount === 2)!;
    expect(pillarTopics.filter((r) => r.pillar === joined.id).map((r) => r.topic).sort()).toEqual(["chess", "games"]);
    expect(joined.title).toBe("games");
    // The same topics always make the same pillar.
    expect(pillarsOf(topics, edges).pillars.map((p) => p.id)).toEqual(pillars.map((p) => p.id));
  });

  it("do not join on one shared thing", () => {
    const { topics, edges } = topicsAndEdges([thing("a", ["x", "y"]), thing("b", ["x"]), thing("c", ["y"])]);
    expect(pillarsOf(topics, edges).pillars).toHaveLength(2);
  });
});

describe("the layout", () => {
  it("puts the biggest pillar in the middle and the rest on a ring of eight", () => {
    const things = Array.from({ length: 12 }, (_, i) => thing(`t${i}`, [`topic${i}`]));
    things.push(thing("x", ["pair", "extra"]), thing("y", ["pair", "extra"]), thing("z1", ["topic1"]), thing("z2", ["topic1"]), thing("z3", ["topic1"]));
    const g = topicsAndEdges(things);
    const p = pillarsOf(g.topics, g.edges);
    const laid = layWorld(p.pillars, p.pillarTopics, things, now);
    expect(laid.pillars[0]).toMatchObject({ x: 0, z: 0, tagCount: 2 });
    const ring = laid.pillars.slice(1, 9).map((q) => Math.round(Math.hypot(q.x, q.z)));
    expect(new Set(ring).size).toBe(1);
    expect(ring[0]).toBeGreaterThanOrEqual(150);
    expect(laid.pillars).toHaveLength(13);
    expect(Math.hypot(laid.pillars[9]!.x, laid.pillars[9]!.z)).toBeCloseTo(Math.hypot(laid.pillars[1]!.x, laid.pillars[1]!.z) * 2, 1);
    expect(laid.bounds.maxX).toBeGreaterThan(0);
  });

  it("stands a thing once for each topic, ranked by how often it is opened", () => {
    const things = [thing("quiet", ["art"]), thing("loved", ["art", "music"], 9), ...Array.from({ length: 12 }, (_, i) => thing(`n${i}`, ["art"]))];
    const g = topicsAndEdges(things);
    const p = pillarsOf(g.topics, g.edges);
    const laid = layWorld(p.pillars, p.pillarTopics, things, now);
    const loved = laid.things.filter((t) => t.id === "loved");
    expect(loved.map((t) => t.tag).sort()).toEqual(["art", "music"]);
    expect(loved.find((t) => t.tag === "art")).toMatchObject({ rank: 1, tier: "hero", main: true, level: 3 });
    expect(loved.find((t) => t.tag === "music")).toMatchObject({ main: false });
    const art = laid.things.filter((t) => t.tag === "art");
    expect(art.filter((t) => t.tier === "hidden")).toHaveLength(4);
    expect(laid.tags.find((t) => t.id === "art")).toMatchObject({ things: 14, shown: 10 });
    const again = layWorld(p.pillars, p.pillarTopics, things, now);
    expect(again.things.map((t) => [t.x, t.y, t.z])).toEqual(laid.things.map((t) => [t.x, t.y, t.z]));
  });

  it("ranks by opens and freshness", () => {
    expect(tierOf(3)).toBe("hero");
    expect(tierOf(10)).toBe("standard");
    expect(tierOf(11)).toBe("hidden");
    expect(popularity({ opens: 2, updatedAt: now.toISOString() }, now)).toBe(14);
    expect(popularity({ opens: 0, updatedAt: "2026-01-01T00:00:00Z" }, now)).toBe(0);
  });
});
