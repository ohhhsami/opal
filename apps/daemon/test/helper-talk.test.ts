import { describe, expect, it } from "vitest";
import { Stage } from "../src/stage.ts";
import { speak } from "../src/speak.ts";
import { newEgg } from "./fixture.ts";

describe("a helper's own conversation", () => {
  it("keeps what is said with a helper out of the thread", async () => {
    const stage = new Stage(await newEgg());
    stage.bubble("user", "hello first");
    stage.bubble("hatchling", "hi", { hatchling: "h_first" });
    stage.bubble("user", "tidy up", { with: "h_tidy" });
    stage.bubble("hatchling", "On it.", { hatchling: "h_tidy" });
    stage.compacted("h_tidy");
    speak(stage, "Done. " + "This sentence is far too long to stay a bubble, so it would have gone on a card in a thread before. ".repeat(2), "h_tidy");
    expect(stage.snapshot().bubbles.map((b) => b.text)).toEqual(["hello first", "hi"]);
    expect(stage.snapshot().cards).toEqual([]);
    const talk = stage.talk("h_tidy");
    expect(talk.map((b) => b.who)).toEqual(["user", "hatchling", "hatchling", "hatchling", "hatchling"]);
    expect(talk.every((b) => b.with === "h_tidy")).toBe(true);
    expect(talk[2]!.mark).toBe("compacted");
    // A new thread does not take it away.
    stage.newThread();
    expect(stage.talk("h_tidy")).toHaveLength(5);
  });
});
