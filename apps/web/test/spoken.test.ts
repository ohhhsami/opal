import { expect, it, vi } from "vitest";
import { levels } from "../src/stage/voice.ts";
import { createNod } from "../src/orb/nod.ts";
import { spoken } from "../src/orb/spoken.ts";

vi.mock("../src/stage/voice.ts", () => ({ levels: vi.fn() }));

it("only starts speech rings on playback, even with the microphone active", () => {
  const nod = createNod();
  let frame = 0;
  const step = (out: number) => {
    vi.mocked(levels).mockReturnValue({ mic: 0.8, out });
    return nod.step(1 / 60, frame++ / 60, true, spoken()).word;
  };

  for (let i = 0; i < 120; i++) expect(step(0)).toBe(0);
  expect(step(0.6)).toBeGreaterThan(0);
  for (let i = 0; i < 120; i++) expect(step(0)).toBe(0);
  expect(step(0.6)).toBeGreaterThan(0);
});
