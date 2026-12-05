import { describe, expect, it } from "vitest";
import { turnTaker, type TurnOut } from "../src/turn-taking.ts";

const setup = (replying = false, shown = "") => {
  const world = { replying, shown };
  const t = turnTaker({ replying: () => world.replying, shown: () => world.shown, pauseMs: 700, clearWords: 3 });
  return { t, world };
};
const kinds = (out: TurnOut[]) => out.map((o) => o.type);
const turn = (out: TurnOut[]) => out.find((o) => o.type === "turn") as Extract<TurnOut, { type: "turn" }> | undefined;

describe("turn-taking", () => {
  it("sends what was said once the pause is long enough", () => {
    const { t } = setup();
    t.speechStart(0);
    t.speechEnd(1000);
    t.segment("Add a page for my orders.", 1200);
    expect(t.tick(1500)).toEqual([]);
    expect(turn(t.tick(1700))).toEqual({ type: "turn", text: "Add a page for my orders." });
    expect(t.tick(3000)).toEqual([]);
  });

  it("joins stretches when the user goes on before the pause is over", () => {
    const { t } = setup();
    t.speechStart(0);
    t.speechEnd(1000);
    t.segment("Add a page", 1100);
    t.speechStart(1400);
    expect(t.tick(2500)).toEqual([]);
    t.speechEnd(3000);
    expect(t.tick(3800)).toEqual([]); // the transcript has not arrived
    t.segment("for my orders.", 3900);
    expect(turn(t.tick(3900))?.text).toBe("Add a page for my orders.");
  });

  it("shows the words while they are spoken", () => {
    const { t } = setup();
    t.speechStart(0);
    expect(t.interim("add a", 500)).toEqual([{ type: "draft", text: "add a" }]);
    t.speechEnd(1000);
    expect(t.segment("Add a page.", 1100)).toEqual([{ type: "draft", text: "Add a page." }]);
  });

  it("holds a reply once a few clear words are spoken over it, and sends the mark", () => {
    const { t, world } = setup(true, "Here is the plan. First");
    t.speechStart(0);
    expect(kinds(t.interim("no", 400))).toEqual(["draft"]);
    expect(t.interim("no wait make it", 900)).toContainEqual({ type: "hold", mark: "Here is the plan. First" });
    world.shown = "Here is the plan. First I will add orders.";
    expect(kinds(t.interim("no wait make it weekly", 1400))).toEqual(["draft"]); // held once
    t.speechEnd(2000);
    t.segment("No wait, make it weekly.", 2200);
    expect(turn(t.tick(2800))).toEqual({ type: "turn", text: "No wait, make it weekly.", heard: "Here is the plan. First" });
  });

  it("holds on a short stretch whose words arrive only when it is over", () => {
    const { t } = setup(true, "Half a reply");
    t.speechStart(0);
    t.speechEnd(600);
    expect(t.segment("Stop doing that please.", 800)).toContainEqual({ type: "hold", mark: "Half a reply" });
  });

  it("lets a reply go on over a noise or a word", () => {
    const { t } = setup(true, "A reply");
    t.speechStart(0);
    t.speechEnd(400);
    t.segment("[cough]", 500);
    expect(t.tick(2000)).toEqual([]);
    t.speechStart(3000);
    t.speechEnd(3400);
    t.segment("Okay.", 3500);
    const out = t.tick(4300);
    expect(turn(out)).toBeUndefined();
    expect(out).toEqual([{ type: "draft", text: "" }]);
  });

  it("accepts a short follow-up question over an earlier reply", () => {
    const { t } = setup(true, "Earlier answer");
    t.speechStart(0);
    t.speechEnd(500);
    expect(t.segment("What happened?", 650)).toContainEqual({type:"hold", mark:"Earlier answer"});
    expect(turn(t.tick(1300))).toEqual({type:"turn", text:"What happened?", heard:"Earlier answer"});
  });

  it("does not hold for one word heard several times", () => {
    const { t } = setup(true, "A reply");
    t.speechStart(0);
    expect(kinds(t.interim("make make make make", 600))).toEqual(["draft"]);
  });

  it("takes a short answer when no reply is in flight", () => {
    const { t } = setup(false);
    t.speechStart(0);
    t.speechEnd(300);
    t.segment("Yes.", 400);
    expect(turn(t.tick(1100))?.text).toBe("Yes.");
  });

  it("ignores a start too short to be speech", () => {
    const { t } = setup();
    t.speechStart(0);
    t.misfire(100);
    expect(turn(t.tick(5000))).toBeUndefined();
  });

  it("keeps the mark when the reply ends while the user is still talking", () => {
    const { t, world } = setup(true, "So far");
    t.speechStart(0);
    t.interim("actually change the colour", 800);
    world.replying = false;
    t.speechEnd(1500);
    t.segment("Actually, change the colour.", 1600);
    expect(turn(t.tick(2300))?.heard).toBe("So far");
  });

  it("releases a held reply when muted", () => {
    const { t } = setup(true, "x");
    t.speechStart(0);
    t.interim("one two three", 500);
    expect(kinds(t.reset())).toEqual(["draft", "release"]);
  });
});
