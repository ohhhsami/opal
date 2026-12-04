import { describe, expect, it } from "vitest";
import { createPresence, LINGER_MS, type Inputs } from "../src/orb/presence.ts";

const base: Inputs = { home: true, chat: false, listening: false, talking: false, busy: false, doing: 0, now: 0 };
const at = (now: number, more: Partial<Inputs> = {}): Inputs => ({ ...base, now, ...more });

describe("who is in front of the room at home", () => {
  it("is down until you talk to it, up while it listens and speaks, and a little after the last word", () => {
    const p = createPresence();
    expect(p.step(at(0)).mode).toBe("away");
    expect(p.step(at(100, { listening: true })).mode).toBe("listening");
    expect(p.step(at(900, { talking: true })).mode).toBe("talking");
    const after = p.step(at(1000));
    expect(after.mode).toBe("idle");
    expect(after.again).toBe(900 + LINGER_MS - 1000);
    expect(p.step(at(900 + LINGER_MS + 1)).mode).toBe("away");
  });

  it("stays up while the conversation is open, and is never up away from home", () => {
    const p = createPresence();
    expect(p.step(at(0, { chat: true })).mode).toBe("idle");
    expect(p.step(at(10, { chat: true, home: false })).mode).toBe("away");
    expect(p.step(at(20, { home: false, listening: true })).mode).toBe("away");
    expect(p.step(at(30, { home: false, talking: true })).mode).toBe("away");
  });

  it("keeps idle Opal by the line with helpers, even with chat open", () => {
    const p = createPresence();
    const opal = { opal: true, alone: false, chat: true };
    expect(p.step(at(0, opal))).toEqual({ mode: "away", again: Infinity });
    expect(p.step(at(10, { ...opal, talking: true })).mode).toBe("talking");
    expect(p.step(at(20, opal)).mode).toBe("away");
    expect(p.step(at(60000, opal)).mode).toBe("away");
  });

  it("shows Opal's own work once, and leaves it by the line when the work ends", () => {
    const p = createPresence();
    const opal = { opal: true, busy: true };
    expect(p.step(at(0, opal)).mode).toBe("thinking");
    expect(p.step(at(20, { ...opal, doing: 10 })).mode).toBe("working");
    expect(p.step(at(1020, { ...opal, doing: 1000 })).mode).toBe("away");
    expect(p.step(at(6000, { ...opal, doing: 5000 })).mode).toBe("away");
    expect(p.step(at(6010, { opal: true })).mode).toBe("away");
    expect(p.step(at(6020, { ...opal, doing: 6020 })).mode).toBe("working");
  });

  it("dismisses current work until fresh speech, a written reply or new work", () => {
    const p = createPresence();
    const work = { opal: true, busy: true, doing: 1 };
    p.step(at(10, work));
    p.dismiss(20);
    expect(p.step(at(6000, work)).mode).toBe("away");
    expect(p.step(at(6010, { ...work, talking: true })).mode).toBe("talking");
    p.dismiss(6020);
    expect(p.step(at(6030, { ...work, talking: true })).mode).toBe("away");
    expect(p.step(at(6040, { ...work, replyAt: 6040 })).mode).toBe("talking");
    p.dismiss(6050);
    expect(p.step(at(6060, { ...work, replyAt: 6040 })).mode).toBe("away");
    expect(p.step(at(6070, { opal: true })).mode).toBe("away");
    expect(p.step(at(6080, work)).mode).toBe("working");
  });

  it("shows a recent written reply briefly, only at home", () => {
    const p = createPresence();
    const reply = { opal: true, replyAt: 100 };
    expect(p.step(at(100, { ...reply, home: false })).mode).toBe("away");
    expect(p.step(at(200, reply)).mode).toBe("talking");
    expect(p.step(at(100 + LINGER_MS, reply)).mode).toBe("away");
  });

  it("thinks where it is: up if you were talking to it, down if it began on its own", () => {
    const up = createPresence();
    up.step(at(0, { listening: true }));
    expect(up.step(at(500, { busy: true })).mode).toBe("thinking");
    expect(up.step(at(60_000, { busy: true })).mode).toBe("thinking");
    const down = createPresence();
    expect(down.step(at(0, { busy: true })).mode).toBe("away");
  });

  it("shows that it has started on something for a second, then goes down for as long as that work lasts", () => {
    const p = createPresence(1000);
    p.step(at(0, { listening: true }));
    p.step(at(200, { busy: true }));
    const first = p.step(at(300, { busy: true, doing: 300 }));
    expect(first).toEqual({ mode: "working", again: 1000 });
    expect(p.step(at(1200, { busy: true, doing: 1100 })).mode).toBe("working");
    expect(p.step(at(1301, { busy: true, doing: 1300 })).mode).toBe("away");
    // More tools in the same work do not bring it back up.
    expect(p.step(at(5000, { busy: true, doing: 4900 })).mode).toBe("away");
    // Its words do, and so does the next piece of work after them.
    expect(p.step(at(6000, { busy: true, doing: 4900, talking: true })).mode).toBe("talking");
    expect(p.step(at(6100, { busy: true, doing: 6050 })).mode).toBe("working");
  });

  it("is left by the line when found already at work", () => {
    const p = createPresence();
    expect(p.step(at(0, { busy: true, doing: 1 })).mode).toBe("away");
    expect(p.step(at(5000, { busy: true, doing: 4000, chat: true })).mode).toBe("away");
  });

  it("keeps Opal in front between turns and throughout its work while there is no helper", () => {
    const p = createPresence(1000);
    expect(p.step(at(0, { opal: true, alone: true })).mode).toBe("idle");
    expect(p.step(at(10, { opal: true, alone: true, busy: true })).mode).toBe("thinking");
    expect(p.step(at(20, { opal: true, alone: true, busy: true, doing: 20 })).mode).toBe("working");
    expect(p.step(at(60_000, { opal: true, alone: true, busy: true, doing: 59_000 })).mode).toBe("working");
    expect(p.step(at(60_100, { opal: true, alone: true, listening: true })).mode).toBe("listening");
    expect(p.step(at(60_200, { opal: true, alone: true })).mode).toBe("idle");
    expect(p.step(at(999_999, { opal: true, alone: true })).mode).toBe("idle");
    // Away from home it is gone like anyone.
    expect(p.step(at(1_000_000, { opal: true, alone: true, home: false })).mode).toBe("away");
  });
});
