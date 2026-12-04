import { describe, expect, it } from "vitest";
import { createPresence, HOME_RETURN_MS, LINGER_MS, type Inputs } from "../src/orb/presence.ts";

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

  it("brings Opal forward by default and waits five seconds after the most recent outside click", () => {
    const p = createPresence();
    expect(p.step(at(0, { opal: true })).mode).toBe("idle");
    const dismissed = { opal: true, dismissedUntil: 100 + HOME_RETURN_MS };
    expect(p.step(at(100, dismissed))).toEqual({ mode: "away", again: 5000 });
    const clickedAgain = { ...dismissed, dismissedUntil: 3100 + HOME_RETURN_MS };
    expect(p.step(at(3100, clickedAgain))).toEqual({ mode: "away", again: 5000 });
    expect(p.step(at(8099, clickedAgain))).toEqual({ mode: "away", again: 1 });
    expect(p.step(at(8100, clickedAgain)).mode).toBe("idle");
  });

  it("keeps a dismissed Opal down even in a conversation and only returns on home", () => {
    const p = createPresence();
    const dismissed = { opal: true, alone: true, chat: true, dismissedUntil: HOME_RETURN_MS };
    expect(p.step(at(100, { ...dismissed, listening: true })).mode).toBe("away");
    expect(p.step(at(200, { ...dismissed, talking: true })).mode).toBe("away");
    expect(p.step(at(HOME_RETURN_MS, { ...dismissed, home: false })).mode).toBe("away");
    expect(p.step(at(HOME_RETURN_MS + 1, dismissed)).mode).toBe("idle");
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

  it("keeps showing Opal's work while there is no helper", () => {
    const p = createPresence(1000);
    expect(p.step(at(0, { alone: true })).mode).toBe("idle");
    expect(p.step(at(10, { alone: true, busy: true })).mode).toBe("thinking");
    expect(p.step(at(20, { alone: true, busy: true, doing: 20 })).mode).toBe("working");
    expect(p.step(at(60_000, { alone: true, busy: true, doing: 59_000 })).mode).toBe("working");
    expect(p.step(at(60_100, { alone: true, listening: true })).mode).toBe("listening");
    expect(p.step(at(60_200, { alone: true })).mode).toBe("idle");
    expect(p.step(at(999_999, { alone: true })).mode).toBe("idle");
    // Away from home it is gone like anyone.
    expect(p.step(at(1_000_000, { alone: true, home: false })).mode).toBe("away");
  });
});
