import { expect, it } from "vitest";
import { gameBuilds } from "../src/game-builds.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

it("restores both game conversations and attributes progress and publication to their own run", async () => {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver: new FakeDriver([]) });
  try {
    for (const [id, words] of [["m.gone1", "Make a game: Four-player tic-tac-toe"], ["m.gtwo2", "Make a game: Quiz night"], ["m.fother", "Make me a figure"]] as const) {
      s.talks.make(id, "h_first");
      s.runs.topics.create(id, "h_first", id, words, "Game");
      s.stage.bubble("user", words, { talk: id });
      egg.db.run("INSERT INTO work_steps(id,input,state) VALUES(?,?,'queued')", id, JSON.stringify({ talk: id }));
    }
    egg.db.run("INSERT INTO runs(id,hatchling,request,status,started_at) VALUES('run_one','h_first','game','done',?)", new Date().toISOString());
    egg.db.run("UPDATE work_steps SET run='run_one',state='verified' WHERE id='m.gone1'");
    egg.db.setMeta("published:run_one", "https://example.org/s/board?revision=3");
    const builds = gameBuilds(s, "m.gtwo2");
    expect(builds).toHaveLength(2);
    expect(builds.find(b => b.id === "gone1")).toEqual({ id: "gone1", title: "Four-player tic-tac-toe", status: "Published", activity: "", site: "board" });
    expect(builds.find(b => b.id === "gtwo2")).toMatchObject({ status: "Queued", site: null, lines: [{ who: "you", text: "Quiz night" }] });
    expect(gameBuilds(s, "m.gone1", true)).toEqual([builds.find(b => b.id === "gone1")]);
  } finally { await s.stop(); egg.db.close(); }
});
