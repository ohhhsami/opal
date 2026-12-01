// The game library's reasoning (world/games-data.ts): which things are games, what the hatchling is asked, what a
// thread holds as Egg says how it is going, and which game came of the asking.
import { describe, expect, it } from "vitest";
import { askOf, beforeOf, countOf, GAME_BRIEF, gamesOf, heard, madeSince, newThread, saidHere } from "../world/games-data.ts";

const site = (id: string, over: Record<string, unknown> = {}) => ({ id, title: id, about: "", thumb: "", kind: "site" as const, together: true, updatedAt: "2026-11-30T10:00:00.000Z", ...over });

describe("a person's games", () => {
  it("are their public things people are in together, the newest first", () => {
    const games = gamesOf([site("old", { updatedAt: "2026-11-01T00:00:00.000Z" }), site("alone", { together: false }), site("doc", { kind: "document" }), site("new", { updatedAt: "2026-11-30T12:00:00.000Z" })]);
    expect(games.map((g) => g.id)).toEqual(["new", "old"]);
  });

  it("the game that came of an asking is one that was not there, else one that changed since", () => {
    const before = beforeOf(gamesOf([site("a"), site("b")]));
    expect(madeSince(before, gamesOf([site("a"), site("b")]))).toBeNull();
    expect(madeSince(before, gamesOf([site("a"), site("b"), site("c")]))?.id).toBe("c");
    expect(madeSince(before, gamesOf([site("a"), site("b", { updatedAt: "2026-11-30T11:00:00.000Z" })]))?.id).toBe("b");
    expect(madeSince({}, [])).toBeNull();
  });
});

describe("what the hatchling is asked for", () => {
  it("is the person's own words as the request, with everything a shared game must be beside them", () => {
    const first = askOf("  four in a row,\n but with gravity flipping ", true);
    expect(first.text).toBe("Make a game: four in a row, but with gravity flipping");
    expect(first.context).toBe(GAME_BRIEF);
    for (const must of ["2 or more people", "browser", "egg.room.state", "table of its own", "together to true", "\"games\"", "public: true", "new: true", "online"]) expect(GAME_BRIEF).toContain(must);
  });

  it("a reply in the same thread goes as it was typed, said to be about the same game", () => {
    const next = askOf("make the board bigger", false);
    expect(next.text).toBe("make the board bigger");
    expect(next.context).toContain("continues the game");
    expect(next.context).toContain("replaces");
  });

  it("is never longer than a turn takes", () => {
    expect(askOf("x".repeat(5000), true).text.length).toBeLessThanOrEqual(620);
  });
});

describe("a thread of making a game", () => {
  const t0 = "2026-11-30T10:00:00.000Z";
  it("holds what the person said, then what Egg says of the hatchling, in the order they were said", () => {
    let thread = saidHere(newThread("g1", {}), "a quiz", t0);
    expect(thread).toMatchObject({ state: "asked", lines: [{ who: "you", text: "a quiz" }] });
    thread = heard(thread, { thread: "g1", state: "working", line: "writing index.html", said: [{ id: "b1", text: "A quiz for four. Building it now.", at: "2026-11-30T10:00:05.000Z" }] });
    expect(thread.state).toBe("working");
    expect(thread.doing).toBe("writing index.html");
    thread = saidHere(thread, "make it harder", "2026-11-30T10:01:00.000Z");
    thread = heard(thread, { thread: "g1", state: "idle", said: [
      { id: "b1", text: "A quiz for four. Building it now.", at: "2026-11-30T10:00:05.000Z" },
      { id: "b2", text: "Quiz Night is online.", at: "2026-11-30T10:03:00.000Z" },
    ] });
    expect(thread.lines.map((l) => `${l.who}:${l.text}`)).toEqual(["you:a quiz", "hatchling:A quiz for four. Building it now.", "you:make it harder", "hatchling:Quiz Night is online."]);
    expect(thread).toMatchObject({ state: "idle", doing: "" });
  });

  it("does not hear what is said of another thread, and keeps what it has when Egg sends no words", () => {
    const thread = heard(saidHere(newThread("g1", {}), "a quiz", t0), { thread: "g1", state: "working", said: [{ id: "b1", text: "On it.", at: "2026-11-30T10:00:05.000Z" }] });
    expect(heard(thread, { thread: "other", state: "failed", error: "no" })).toBe(thread);
    expect(heard(thread, { thread: "g1", state: "working", line: "testing it" }).lines).toHaveLength(2);
  });

  it("says why when Egg could not pass it on", () => {
    expect(heard(saidHere(newThread("g1", {}), "a quiz", t0), { thread: "g1", state: "failed", error: "Egg is offline" })).toMatchObject({ state: "failed", error: "Egg is offline" });
  });
});

describe("what a live share says of its people", () => {
  it("a game counts who is at its table; anything else, who is given it of how many may be", () => {
    expect(countOf({ kind: "game", viewers: 4, max: 20, seated: 3 })).toBe("3");
    expect(countOf({ kind: "game", viewers: 4, max: 20 })).toBe("0");
    expect(countOf({ kind: "screen", viewers: 4, max: 20 })).toBe("4/20");
  });
});
