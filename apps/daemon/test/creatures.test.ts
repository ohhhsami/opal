// Making a creature in Egg (plan/37-creatures.md): the tool puts a draft on the turntable, Keep makes it the
// hatchling's body in the definition or the owner's figure on the network, and nothing is anyone's before Keep.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import type { CheckCreature } from "../src/creatures/likeness.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const BODY = { name: "Puff", body: [{ kind: "ball", at: [0, 0.4, 0], r: 0.4, colour: "#7FC8FF" }], eyes: { x: 0.12, y: 0.5, r: 0.05 }, move: { gait: "glide", hover: 0.1 } };
const tidier = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: ["c_orders"], write: ["c_orders"], definition: false, internet: false }, approval: { auto: [], ask: ["record.delete"] }, budget: { tokensPerRun: 30000, runsPerDay: 20 }, createdBy: "h_first", why: "x" };

type Sent = { method: string; path: string; body?: Record<string, unknown> };

async function setup(checkCreature: CheckCreature = async () => ({ matches: true, feedback: "" })) {
  const egg = await newEgg();
  const sent: Sent[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = String(input).replace("https://net.test", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    sent.push({ method, path, body });
    if (path === "/figures" && method === "POST") return Response.json({ doc: { ...body.doc, id: "abcdefghijklmnop" }, fixed: [] });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: settings as never, keys: { cloudUrl: "https://net.test", cloudToken: "t", networkToken: "tok", networkAccount: { id: "a_ada", name: "ada" } } as never, fetcher });
  // Opal has no body: a creature is made for a helper.
  await egg.store.userEdit([{ path: "hatchlings/h_tidy.json", content: serialise(tidier) }], "A helper");
  const h = egg.definition.hatchlings.h_tidy!;
  const tool = eggTools(s, { id: "run_1", checkCreature, hatchling: h, tree: null, cwd: mkdtempSync(join(tmpdir(), "egg-creature-")) }).find((t) => t.name === "creature")!;
  const events: { type: string }[] = [];
  egg.stream.subscribe((ev) => void events.push(ev));
  return { egg, s, h, tool, sent, events };
}

describe("making a creature", () => {
  it("is offered to every hatchling and puts a draft on the turntable, nothing kept", async () => {
    const { egg, s, tool, events } = await setup();
    expect(tool).toBeTruthy();
    const said = await tool.handler({ action: "write", document: { ...BODY, junk: 1 } });
    expect(said).toMatch(/On the turntable as draft/);
    expect(said).toMatch(/unknown: junk/);
    expect(s.creatures.pending()).toHaveLength(1);
    expect(events.some((e) => e.type === "creature.draft")).toBe(true);
    expect(Object.keys(egg.definition.creatures)).toHaveLength(0);
  });

  it("rejects a schema fallback before review and preserves the last passing revision", async () => {
    let reviews = 0;
    const { s, tool, events } = await setup(async (doc) => {
      reviews++;
      return { matches: doc.body[0]!.colour === "#7FC8FF", feedback: "Use the chosen blue surface." };
    });
    expect(await tool.handler({ action: "write", document: { name: "Puff", body: [{ kind: "sphere" }] } })).toMatch(/No usable body geometry/);
    expect(reviews).toBe(0);
    await tool.handler({ action: "write", document: BODY });
    const original = s.creatures.pending()[0]!;
    const wrong = { ...BODY, body: [{ ...BODY.body[0], colour: "#FF0080" }] };
    expect(await tool.handler({ action: "write", draft: original.id, document: wrong })).toMatch(/Use the chosen blue/);
    expect(s.creatures.pending()).toEqual([original]);
    expect(events.filter(e => e.type === "creature.draft")).toHaveLength(1);
  });

  it("keeps a candidate private when the reviewer is unavailable", async () => {
    const { tool, s, events } = await setup(async () => { throw new Error("Review unavailable"); });
    expect(await tool.handler({ action: "write", document: BODY })).toMatch(/Not done. Review unavailable/);
    expect(s.creatures.pending()).toHaveLength(0);
    expect(events.filter(e => e.type === "creature.draft")).toHaveLength(0);
  });

  it("keeps a draft dropped during review off the turntable", async () => {
    let resume: (() => void) | undefined;
    let hold = false;
    const { s, tool } = await setup(async () => {
      if (hold) await new Promise<void>(resolve => { resume = resolve; });
      return { matches: true, feedback: "" };
    });
    await tool.handler({ action: "write", document: BODY });
    const draft = s.creatures.pending()[0]!.id;
    hold = true;
    const changing = tool.handler({ action: "write", draft, document: BODY });
    s.creatures.drop(draft);
    resume!();
    expect(await changing).toMatch(/draft changed during review/);
    expect(s.creatures.pending()).toHaveLength(0);
  });

  it("writes the same draft again in place, and Keep makes it the hatchling's body", async () => {
    const { egg, s, h, tool } = await setup();
    await tool.handler({ action: "write", document: BODY });
    const draft = s.creatures.pending()[0]!.id;
    await tool.handler({ action: "write", draft, document: { ...BODY, name: "Puff two" } });
    expect(s.creatures.pending()).toHaveLength(1);
    const ref = await s.creatures.keep(draft);
    expect(ref).toMatch(/^own:[a-z2-7]{16}$/);
    const id = ref.slice(4);
    expect(egg.definition.creatures[id]?.name).toBe("Puff two");
    expect(egg.definition.hatchlings[h.id]?.species).toBe(ref);
    expect(s.creatures.pending()).toHaveLength(0);
    await s.creatures.setOpen(id, true);
    expect(egg.definition.creatures[id]?.open).toBe(true);
    await s.creatures.remove(id);
    expect(egg.definition.creatures[id]).toBeUndefined();
    expect(egg.definition.hatchlings[h.id]?.species).toBeUndefined();
  });

  it("refuses a body or a voice for Opal, which has neither", async () => {
    const { egg, s, tool } = await setup();
    expect(await tool.handler({ action: "write", hatchling: "h_first", document: BODY })).toMatch(/^Not done\. Opal has no body/);
    expect(s.creatures.pending()).toHaveLength(0);
    expect(await tool.handler({ action: "voice", hatchling: "h_first", tone: "robot" })).toMatch(/^Not done\. Opal speaks plainly/);
    expect(egg.definition.hatchlings.h_first?.tone).toBeUndefined();
  });

  it("gives a helper a personality, then the owner's own words for it, and takes them back", async () => {
    const { egg, tool, h } = await setup();
    const now = () => egg.definition.hatchlings[h.id]!;
    await tool.handler({ action: "voice", tone: "robot" });
    expect(await tool.handler({ action: "personality", personality: "dry" })).toBe("Pip is now dry.");
    // A personality chosen: the voice chosen before it goes, to follow the new one.
    expect([now().personality, now().tone, now().manner]).toEqual(["dry", undefined, undefined]);
    expect(await tool.handler({ action: "personality", words: "  Talks like a tired\nnight porter. " })).toBe("Pip now talks that way.");
    expect([now().personality, now().manner]).toEqual(["dry", "Talks like a tired night porter."]);
    // Another personality is talked in its own manner.
    await tool.handler({ action: "personality", personality: "witty" });
    expect([now().personality, now().manner]).toEqual(["witty", undefined]);
    await tool.handler({ action: "personality", personality: "none", words: "Short. No small talk." });
    expect([now().personality, now().manner]).toEqual(["none", "Short. No small talk."]);
    expect(await tool.handler({ action: "personality", words: "" })).toBe("Pip talks as its personality does again.");
    expect(now().manner).toBeUndefined();
    // Opal has none of the list, and may still be given words.
    await tool.handler({ action: "personality", hatchling: "h_first", words: "Brisk, a little wry." });
    expect(egg.definition.hatchlings.h_first?.manner).toBe("Brisk, a little wry.");
  });

  it("keeps the owner's figure on the network and wears it there", async () => {
    const { s, tool, sent } = await setup();
    await tool.handler({ action: "write", for: "me", document: BODY });
    const ref = await s.creatures.keep(s.creatures.pending()[0]!.id);
    expect(ref).toBe("own:abcdefghijklmnop");
    expect(sent.map((x) => `${x.method} ${x.path}`)).toEqual(["POST /figures", "PUT /figures/look"]);
    expect(sent[1]!.body).toEqual({ look: ref });
  });
});
