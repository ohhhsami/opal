// A hatchling makes files in any format and hands them over: kept in the egg, shown as a card that previews them.
import { lookOf, mimeOf } from "@egg/schema";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { librariesPresent, offerLibraries } from "../src/make/libraries.ts";
import { ffmpegPath } from "../src/make/render.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

async function world() {
  const egg = await newEgg();
  const s = new Services(egg, { driver: new FakeDriver(), settings: settings as never, keys: {} as never });
  const cwd = mkdtempSync(join(tmpdir(), "egg-files-"));
  const h = Object.values(egg.definition.hatchlings)[0]!;
  const tools = eggTools(s, { id: "run_1", hatchling: h, tree: null, cwd });
  const tool = (name: string) => tools.find((t) => t.name === name)!;
  return { egg, s, cwd, tool };
}

describe("what a file is", () => {
  it("knows each common format by its name", () => {
    expect(lookOf("Plan.docx")).toBe("word");
    expect(lookOf("Budget.xlsx")).toBe("sheet");
    expect(lookOf("data.csv")).toBe("sheet");
    expect(lookOf("Deck.pptx")).toBe("slides");
    expect(lookOf("intro.mp4")).toBe("video");
    expect(lookOf("loop.gif")).toBe("image");
    expect(lookOf("wave.lottie")).toBe("lottie");
    expect(lookOf("wave.lottie.json")).toBe("lottie");
    expect(lookOf("data.json")).toBe("text");
    expect(lookOf("Notes.md")).toBe("markdown");
    expect(lookOf("thing.bin")).toBe("other");
    expect(mimeOf("Deck.pptx")).toContain("presentationml");
  });

  it("brings the libraries for making them within reach of the agent", () => {
    expect(Object.values(librariesPresent()).every(Boolean)).toBe(true);
    const env: NodeJS.ProcessEnv = { PATH: "/usr/bin:/bin" };
    offerLibraries(env);
    const dir = mkdtempSync(join(tmpdir(), "egg-make-"));
    writeFileSync(join(dir, "make.cjs"), `const { Document, Packer, Paragraph } = require("docx"); Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Hi")] }] })).then((b) => require("fs").writeFileSync("a.docx", b));`);
    execFileSync(process.execPath, ["make.cjs"], { cwd: dir, env });
    expect(readFileSync(join(dir, "a.docx")).subarray(0, 2).toString()).toBe("PK");
  });
});

describe("handing a file over", () => {
  it("keeps it and shows it as a card", async () => {
    const { egg, s, cwd, tool } = await world();
    writeFileSync(join(cwd, "Budget.csv"), "Item,Cost\nFlights,920\n");
    const said = await tool("file").handler({ path: "Budget.csv", topic: "Trip" });
    const id = /Kept as (file_\w+)/.exec(said)?.[1];
    expect(id).toBeTruthy();
    expect(existsSync(join(egg.dir, "files", id!))).toBe(true);
    expect(egg.db.get<{ mime: string; source: string }>("SELECT mime, source FROM files WHERE id = ?", id!)).toMatchObject({ mime: "text/csv", source: expect.stringContaining("hatchling:") });
    const card = s.stage.snapshot().cards.find((c) => c.kind === "file");
    expect(card?.content).toMatchObject({ file: id, title: "Budget" });
    expect(card?.topic).toBe("Trip");
  });

  it("returns a delegated file to the thread that asked, even after a thread switch", async () => {
    const { egg, s, cwd } = await world();
    const thread = s.stage.thread;
    const hatchling = { ...Object.values(egg.definition.hatchlings)[0]!, id: "h_reader" };
    const file = eggTools(s, { id: "run_reader", hatchling, tree: null, cwd, here: true, thread }).find((tool) => tool.name === "file")!;
    writeFileSync(join(cwd, "Reading.md"), "# Reading");
    await file.handler({ path: "Reading.md" });
    expect(egg.stream.since(0)).toContainEqual(expect.objectContaining({ type: "card", deliveryThread: thread }));
    s.stage.newThread();
    const head = egg.stream.head;
    await file.handler({ path: "Reading.md", title: "Second reading" });
    expect(egg.stream.since(head).some((event) => event.type === "card")).toBe(false);
    expect(s.stage.snapshot().cards).toHaveLength(0);
    s.stage.openThread(thread);
    expect(s.stage.snapshot().cards.map((card) => card.content.title)).toEqual(["Reading", "Second reading"]);
  });

  it("keeps it without a card when asked", async () => {
    const { s, cwd, tool } = await world();
    writeFileSync(join(cwd, "a.txt"), "hi");
    expect(await tool("file").handler({ path: "a.txt", show: false })).toContain('"component":"File"');
    expect(s.stage.snapshot().cards.some((c) => c.kind === "file")).toBe(false);
  });

  it("makes in .make/, which git never sees", async () => {
    const { cwd } = await world();
    execFileSync("git", ["init", "-q"], { cwd });
    const { prepareScratch } = await import("../src/make/scratch.ts");
    prepareScratch(cwd);
    prepareScratch(cwd);
    writeFileSync(join(cwd, ".make", "deck.cjs"), "1");
    expect(execFileSync("git", ["status", "--porcelain", "-uall"], { cwd }).toString()).toBe("");
    expect(readFileSync(join(cwd, ".git", "info", "exclude"), "utf8").split("\n").filter((l) => l === ".make/")).toHaveLength(1);
  });

  it("never takes a file from outside its folder", async () => {
    const { cwd, tool } = await world();
    expect(await tool("file").handler({ path: join(homedir(), ".zshrc") })).toMatch(/^Not kept/);
    expect(await tool("file").handler({ path: "../../../etc/hosts" })).toMatch(/^Not kept/);
    mkdirSync(join(cwd, "sub"));
    expect(await tool("file").handler({ path: "sub" })).toMatch(/^Not kept/);
  });
});

const chrome = existsSync("/Applications/Google Chrome.app") && existsSync(ffmpegPath()?.replace(/ffmpeg$/, "ffprobe") ?? "");

describe.runIf(chrome)("rendering HTML", () => {
  it("records a motion graphic as a video, frame by frame", async () => {
    const { egg, cwd, tool } = await world();
    writeFileSync(join(cwd, "intro.html"), `<body style="margin:0"><div style="width:100px;height:100px;background:#7a5cff;animation:m 1s linear forwards"></div><style>@keyframes m{to{transform:translateX(300px)}}</style></body>`);
    const said = await tool("render").handler({ path: "intro.html", to: "mp4", seconds: 1, fps: 10, width: 640, height: 360 });
    const id = /Kept as (file_\w+) \(intro\.mp4/.exec(said)?.[1];
    expect(id, said).toBeTruthy();
    const probe = execFileSync(ffmpegPath()!.replace(/ffmpeg$/, "ffprobe"), ["-v", "error", "-count_frames", "-show_entries", "stream=width,height,nb_read_frames", "-of", "csv=p=0", join(egg.dir, "files", id!)]).toString().trim();
    expect(probe).toBe("640,360,10");
  }, 60_000);

  it("prints a PDF", async () => {
    const { egg, cwd, tool } = await world();
    writeFileSync(join(cwd, "doc.html"), "<h1>Hello</h1>");
    const id = /Kept as (file_\w+)/.exec(await tool("render").handler({ path: "doc.html", to: "pdf", name: "Hello", show: false }))?.[1];
    expect(readFileSync(join(egg.dir, "files", id!)).subarray(0, 4).toString()).toBe("%PDF");
  }, 60_000);

  it("writes a test frame to .make/ without keeping it", async () => {
    const { egg, cwd, tool } = await world();
    writeFileSync(join(cwd, "frame.html"), "<h1>Frame</h1>");
    const said = await tool("render").handler({ path: "frame.html", to: "png", keep: false });
    expect(said).toContain(join(cwd, ".make", "frame.png"));
    expect(existsSync(join(cwd, ".make", "frame.png"))).toBe(true);
    expect(egg.db.all("SELECT id FROM files")).toHaveLength(0);
  }, 60_000);
});
