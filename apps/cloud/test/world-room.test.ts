import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { WorldTell } from "@egg/schema/world";
import { loudness, reactionOf } from "@egg/schema/world";
import { pillarsOf, topicsAndEdges } from "../src/world/graph.ts";
import { layWorld } from "../src/world/layout.ts";
import { Room } from "../src/world/room.ts";
import { addOpen, cellsOf, keepOpens, migrateWorld, opensOf, placesOf, putLayout, streamOf } from "../src/world/store.ts";
import { nearest, newPace, tooFast } from "../src/world/talk.ts";
import type { Sql } from "../src/store/sql.ts";

function room(nearby = false) {
  const told: { to: string; m: WorldTell }[] = [];
  let now = 1_000_000;
  let n = 0;
  const r = new Room({ tell: (to, m) => told.push({ to, m }), now: () => now, id: () => `x${(n += 1)}`, thing: (id) => (id === "game1" ? { id, title: "Chess", thumb: "t1" } : null), nearby });
  const at = (id: string, x: number, z = 0) => r.receive(id, { type: "here", x, y: 20, z, heading: 0, moving: true });
  const come = (id: string, x: number, guest = false) => { r.enter(id, id, guest); at(id, x); };
  const got = (to: string, type: WorldTell["type"]) => told.filter((t) => t.to === to && t.m.type === type).map((t) => t.m);
  return { r, told, at, come, got, clear: () => { told.length = 0; }, tick: (ms: number) => { now += ms; } };
}

describe("who is in the world", () => {
  it("tells a newcomer who is here, and the others of the newcomer, a guest as one", () => {
    const w = room();
    w.come("ada", 0);
    w.come("guest", 10, true);
    w.clear();
    w.come("bob", 5);
    expect(w.got("bob", "people")[0]).toMatchObject({ people: [{ id: "ada", x: 0 }, { id: "guest", x: 10, guest: true }] });
    expect((w.got("bob", "people")[0] as { people: { guest?: true }[] }).people[0]).not.toHaveProperty("guest");
    expect(w.got("ada", "person")).toHaveLength(1);
    expect(w.got("guest", "person")).toHaveLength(1);
    w.clear();
    w.at("guest", 12);
    expect(w.got("ada", "person")).toMatchObject([{ person: { id: "guest", x: 12, guest: true } }]);
    w.r.leave("guest");
    expect(w.got("ada", "gone")).toEqual([{ type: "gone", id: "guest" }]);
  });

  it("names a guest by chance when they give none, and lets only a guest rename", () => {
    const w = room();
    w.come("ada", 0);
    w.r.enter("g1", "  ", true); w.at("g1", 4);
    expect(w.r.people.get("g1")!.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    w.clear();
    w.r.receive("g1", { type: "name", name: " Pip\u0007 " });
    expect(w.got("ada", "person")).toMatchObject([{ person: { id: "g1", name: "Pip" } }]);
    w.r.receive("ada", { type: "name", name: "Someone else" });
    expect(w.r.people.get("ada")!.name).toBe("ada");
  });

  it("tells those far off of a move only now and then", () => {
    const w = room();
    w.come("ada", 0);
    w.come("far", 5000);
    w.come("near", 100);
    w.clear();
    w.tick(300); w.at("ada", 1);
    w.tick(300); w.at("ada", 2);
    expect(w.got("near", "person")).toHaveLength(2);
    expect(w.got("far", "person")).toHaveLength(0);
    w.tick(2000); w.at("ada", 3);
    expect(w.got("far", "person")).toHaveLength(1);
  });
});

describe("public room presence", () => {
  it("bounds the first roster and subsequent updates, and replaces people as the viewer moves", () => {
    const w = room(true);
    for (let n = 1; n <= 30; n += 1) w.come(`p${n}`, n * 10);
    w.come("far", 5000);
    w.clear();
    w.come("viewer", 0);
    const seen = new Set<string>();
    const apply = () => {
      for (const { to, m } of w.told) {
        if (to !== "viewer") continue;
        if (m.type === "people") { seen.clear(); for (const p of m.people) seen.add(p.id); }
        if (m.type === "gone") seen.delete(m.id);
        if (m.type === "person") seen.add(m.person.id);
        expect(seen.size).toBeLessThanOrEqual(20);
      }
      w.clear();
    };
    apply();
    expect([...seen]).toEqual(Array.from({ length: 20 }, (_, n) => `p${n + 1}`));
    w.at("far", 5001);
    expect(w.got("viewer", "person")).toHaveLength(0);
    w.tick(1000); w.at("viewer", 5000); apply();
    expect([...seen]).toEqual(["far"]);
    w.r.leave("far"); apply();
    expect(seen.size).toBe(0);
  });

  it("holds the person being followed and includes the sender of a private line before delivering it", () => {
    const w = room(true);
    w.come("viewer", 0); w.come("follow", 30); w.come("sender", 90);
    w.r.receive("viewer", { type: "here", x: 0, y: 20, z: 0, heading: 0, moving: true, follow: "follow" });
    for (let n = 1; n <= 22; n += 1) w.come(`p${n}`, n);
    expect(w.got("viewer", "gone")).not.toContainEqual({ type: "gone", id: "follow" });
    expect(w.got("viewer", "gone")).toContainEqual({ type: "gone", id: "sender" });
    w.clear();
    w.r.receive("sender", { type: "say", text: "hello", to: "viewer" });
    expect(w.told.filter(({ to }) => to === "viewer").map(({ m }) => m)).toMatchObject([
      { type: "gone" }, { type: "person", person: { id: "sender" } }, { type: "said", who: "sender", to: "viewer" },
    ]);
  });
});

describe("talking", () => {
  it("is read by those near and only seen by those far, and a guest may not", () => {
    const w = room();
    w.come("ada", 0); w.come("near", 100); w.come("far", 400); w.come("guest", 3, true);
    w.clear();
    w.r.receive("ada", { type: "say", text: "  hello\u0007   there " });
    expect(w.got("ada", "said")[0]).toMatchObject({ who: "ada", text: "hello there", full: true });
    expect(w.got("near", "said")[0]).toMatchObject({ text: "hello there", full: true });
    expect(w.got("guest", "said")[0]).toMatchObject({ full: true });
    expect(w.got("far", "said")[0]).toMatchObject({ text: "", full: false });
    w.r.receive("guest", { type: "say", text: "hi" });
    expect(w.got("guest", "refused")).toHaveLength(1);
    expect(w.got("ada", "said")).toHaveLength(1);
  });

  it("says a thing to one person near, and to nobody else", () => {
    const w = room();
    w.come("ada", 0); w.come("bob", 100); w.come("near", 50); w.come("far", 400); w.come("guest", 3, true);
    w.clear();
    w.r.receive("ada", { type: "say", text: " psst ", to: "bob" });
    const line = { type: "said", who: "ada", text: "psst", full: true, to: "bob" };
    expect(w.got("ada", "said")).toMatchObject([line]);
    expect(w.got("bob", "said")).toMatchObject([line]);
    expect(w.got("near", "said")).toHaveLength(0);
    expect(w.got("far", "said")).toHaveLength(0);
    // Not to someone too far to have read it aloud, a guest, oneself or nobody; and not from a guest.
    for (const to of ["far", "guest", "ada", "nobody"]) { w.tick(1000); w.r.receive("ada", { type: "say", text: "psst", to }); }
    expect(w.got("ada", "refused").map((m) => (m as { message: string }).message)).toEqual(["Too far", "Not signed in", "Not here", "Not here"]);
    w.r.receive("guest", { type: "say", text: ":clap:", to: "ada" });
    expect(w.got("guest", "refused")).toMatchObject([{ message: "Sign in to talk" }]);
    expect(w.told.filter((t) => t.m.type === "said")).toHaveLength(2);
    // Paced like anything said aloud.
    w.r.receive("ada", { type: "say", text: "again", to: "bob" });
    w.r.receive("ada", { type: "say", text: "and again", to: "bob" });
    expect(w.got("ada", "refused")).toHaveLength(5);
    expect(w.got("bob", "said")).toHaveLength(2);
  });

  it("lets a guest send the glad reactions and nothing else", () => {
    const w = room();
    w.come("ada", 0); w.come("guest", 3, true);
    w.clear();
    w.r.receive("guest", { type: "say", text: ":angry:" });
    w.tick(300); w.r.receive("guest", { type: "say", text: ":sad:" });
    expect(w.got("guest", "refused")).toHaveLength(2);
    expect(w.got("ada", "said")).toHaveLength(0);
    w.tick(300); w.r.receive("guest", { type: "say", text: ":clap:" });
    expect(w.got("ada", "said")).toMatchObject([{ who: "guest", text: ":clap:", full: true }]);
  });

  it("lets reactions come faster than words, and stops at forty a minute", () => {
    const pace = newPace();
    expect(tooFast(pace, "hi", 0 + 10_000)).toBeNull();
    expect(tooFast(pace, "again", 10_300)).toBe("Slower");
    expect(tooFast(pace, ":heart:", 10_300)).toBeNull();
    expect(tooFast(pace, ":heart:", 10_400)).toBe("Slower");
    for (let i = 0; i < 38; i += 1) expect(tooFast(pace, ":fire:", 11_000 + i * 250)).toBeNull();
    expect(tooFast(pace, ":fire:", 30_000)).toBe("Wait a minute");
    expect(tooFast(pace, ":fire:", 80_000)).toBeNull();
    expect(reactionOf(":heart:")).toBe("heart");
    expect(reactionOf(":nope:")).toBeNull();
    expect(reactionOf("I :heart: it")).toBeNull();
  });

  it("picks the nearest few, those signed in first when asked", () => {
    const people = [{ id: "a", x: 10, y: 0, z: 0, guest: true }, { id: "b", x: 20, y: 0, z: 0, guest: false }, { id: "c", x: 500, y: 0, z: 0, guest: false }];
    expect(nearest({ x: 0, y: 0, z: 0 }, people, 96, 1).map((p) => p.id)).toEqual(["a"]);
    expect(nearest({ x: 0, y: 0, z: 0 }, people, 96, 1, (p) => !p.guest).map((p) => p.id)).toEqual(["b"]);
    expect(loudness(5)).toBe(1);
    expect(loudness(20)).toBeCloseTo(0.59, 1);
    expect(loudness(70)).toBe(0);
  });
});

describe("sharing", () => {
  it("roots the host, reaches those inside the circle, and ends when the host leaves", () => {
    const w = room();
    w.come("ada", 0); w.come("near", 50); w.come("far", 300);
    w.clear();
    w.r.receive("ada", { type: "share:start", kind: "screen", title: "Demo", video: true, audio: false });
    const share = [...w.r.shares.values()][0]!;
    expect(share).toMatchObject({ role: "origin", title: "Demo", viewers: 1 });
    expect(w.got("far", "share").length).toBeGreaterThan(0);
    expect(w.got("near", "watch")).toEqual([{ type: "watch", id: share.id, on: true }]);
    expect(w.got("far", "watch")).toHaveLength(0);
    expect(w.got("ada", "audience")[0]).toMatchObject({ add: ["near"], remove: [] });
    w.at("ada", 200);
    expect(w.r.people.get("ada")!.x).toBe(0);
    w.clear();
    w.at("near", 200);
    expect(w.got("near", "watch")).toEqual([{ type: "watch", id: share.id, on: false }]);
    // Only a host and its audience are introduced to each other.
    w.at("near", 50);
    w.clear();
    w.r.receive("ada", { type: "rtc", to: "near", share: share.id, data: { sdp: 1 } });
    w.r.receive("ada", { type: "rtc", to: "far", share: share.id, data: { sdp: 1 } });
    w.r.receive("far", { type: "rtc", to: "ada", share: share.id, data: { sdp: 1 } });
    expect(w.told.filter((t) => t.m.type === "rtc").map((t) => t.to)).toEqual(["near"]);
    w.r.leave("ada");
    expect(w.r.shares.size).toBe(0);
    expect(w.got("near", "share:end")).toHaveLength(1);
  });

  it("makes a second sharer inside the circle ask, and ends theirs when they walk out", () => {
    const w = room();
    w.come("ada", 0); w.come("bob", 40);
    w.r.receive("ada", { type: "share:start", kind: "screen", video: true, audio: false });
    const origin = [...w.r.shares.values()][0]!;
    w.clear();
    w.r.receive("bob", { type: "share:start", kind: "camera", video: true, audio: true });
    expect(w.got("bob", "join:needed")).toHaveLength(1);
    expect(w.r.shares.size).toBe(1);
    w.r.receive("bob", { type: "join:ask", kind: "camera" });
    expect(w.got("ada", "join:asked")[0]).toMatchObject({ who: "bob", kind: "camera", anchor: origin.id });
    w.r.receive("eve", { type: "join:decide", anchor: origin.id, who: "bob", yes: true });
    w.r.receive("ada", { type: "join:decide", anchor: origin.id, who: "bob", yes: true });
    expect(w.got("bob", "join:answer")[0]).toMatchObject({ yes: true });
    w.r.receive("bob", { type: "share:start", kind: "camera", video: true, audio: true });
    const member = [...w.r.shares.values()].find((s) => s.host === "bob")!;
    expect(member).toMatchObject({ role: "member", anchor: origin.id, anchorHost: "ada", title: "" });
    w.at("bob", 300);
    expect(w.r.shares.has(member.id)).toBe(false);
    // The yes was used once.
    w.at("bob", 40);
    w.clear();
    w.r.receive("bob", { type: "share:start", kind: "camera", video: true, audio: true });
    expect(w.got("bob", "join:needed")).toHaveLength(1);
  });

  it("lets the host put a member out, and ends members with the origin", () => {
    const w = room();
    w.come("ada", 0); w.come("bob", 40);
    w.r.receive("ada", { type: "share:start", kind: "screen", video: true, audio: false });
    const origin = [...w.r.shares.values()][0]!;
    const join = () => { w.r.receive("bob", { type: "join:ask", kind: "audio" }); w.r.receive("ada", { type: "join:decide", anchor: origin.id, who: "bob", yes: true }); w.r.receive("bob", { type: "share:start", kind: "audio", video: false, audio: true }); };
    join();
    const member = [...w.r.shares.values()].find((s) => s.host === "bob")!;
    w.r.receive("ada", { type: "join:kick", share: member.id });
    expect(w.got("bob", "kicked")).toHaveLength(1);
    expect(w.r.shares.size).toBe(1);
    join();
    expect(w.r.shares.size).toBe(2);
    w.r.receive("ada", { type: "share:stop" });
    expect(w.r.shares.size).toBe(0);
  });

  it("keeps one of each kind, and a walking voice and a camera end each other", () => {
    const w = room();
    w.come("ada", 0);
    w.r.receive("ada", { type: "voice:start" });
    expect([...w.r.shares.values()].map((s) => [s.kind, s.role])).toEqual([["voice", "voice"]]);
    w.r.receive("ada", { type: "share:start", kind: "screen", video: true, audio: false });
    expect(w.r.shares.size).toBe(2);
    w.r.receive("ada", { type: "share:start", kind: "camera", video: true, audio: true });
    expect([...w.r.shares.values()].map((s) => s.kind).sort()).toEqual(["camera", "screen"]);
    w.r.receive("ada", { type: "voice:start" });
    expect([...w.r.shares.values()].map((s) => s.kind).sort()).toEqual(["screen", "voice"]);
    w.r.receive("ada", { type: "share:start", kind: "game", thing: "nope", video: false, audio: false });
    expect(w.got("ada", "refused")).toHaveLength(1);
    w.r.receive("ada", { type: "share:start", kind: "game", thing: "game1", video: false, audio: false });
    expect([...w.r.shares.values()].find((s) => s.kind === "game")).toMatchObject({ title: "Chess", thing: { id: "game1", thumb: "t1" } });
  });
});

describe("what the world keeps", () => {
  it("sends the cells asked for, things only where they are shown, and finds where a thing stands", () => {
    const d = new DatabaseSync(":memory:");
    const sql: Sql = { exec: (query, ...params) => d.prepare(query).all(...(params as never[])) as never[] };
    migrateWorld(sql);
    const things = Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, about: "", owner: "ada", kind: "site" as const, together: false, updatedAt: "2026-11-01T00:00:00Z", thumb: "", topics: ["art"], opens: 14 - i }));
    const g = topicsAndEdges(things);
    const p = pillarsOf(g.topics, g.edges);
    const built = putLayout(sql, layWorld(p.pillars, p.pillarTopics, things, new Date("2026-11-30T00:00:00Z")), new Date("2026-11-30T00:00:00Z"));
    expect(built).toMatchObject({ pillars: 1, tags: 1, things: 14 });
    const all = streamOf(sql, { x0: -3, x1: 3, z0: -3, z1: 3 });
    expect(all.pillars).toHaveLength(1);
    expect(all.things).toHaveLength(10);
    expect(streamOf(sql, { x0: 500, x1: 501, z0: 500, z1: 501 })).toMatchObject({ things: [], tags: [] });
    expect(streamOf(sql, { x0: 30, x1: 31, z0: 0, z1: 1 }).pillars).toHaveLength(1);
    expect(placesOf(sql, ["t0", "zz"]).get("t0")).toMatchObject({ rank: 1, main: true });
    expect(cellsOf({ x0: 9, x1: -9, z0: 0, z1: 9999 })).toEqual({ x0: -9, x1: 7, z0: 0, z1: 16 });
    addOpen(sql, "t3"); addOpen(sql, "t3"); addOpen(sql, "gone");
    keepOpens(sql, new Set(["t3"]), 0);
    expect([...opensOf(sql)]).toEqual([["t3", 2]]);
  });
});
