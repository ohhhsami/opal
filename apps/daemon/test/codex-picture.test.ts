import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askPicture } from "../src/data/picture-ask.ts";
import { codexPicture } from "../src/runs/codex-picture.ts";
import { newEgg } from "./fixture.ts";

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
let home: string;

// The same stdio boundary as the installed CLI. No login, network or real account.
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "opal-images-"));
  const cli = join(home, "codex.cjs");
  vi.stubEnv("CODEX_HOME", home);
  vi.stubEnv("CODEX_PATH", cli);
  vi.stubEnv("OPENAI_API_KEY", "must-not-be-used");
  vi.stubEnv("CODEX_API_KEY", "must-not-be-used");
  writeFileSync(cli, `#!/usr/bin/env node
const {writeFileSync} = require("node:fs");
const mode = process.env.OPAL_TEST_IMAGE;
const send = m => console.log(JSON.stringify(m));
if (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY) process.exit(1);
require("node:readline").createInterface({input:process.stdin}).on("line", line => {
  const {id, method, params} = JSON.parse(line);
  const reply = result => send({id, result});
  if (method === "initialize") reply({});
  if (method === "account/read") reply({account:mode === "signed-out" ? null : {type:"chatgpt", planType:"pro"}});
  if (method === "modelProvider/capabilities/read") reply({imageGeneration:mode !== "unsupported"});
  if (method === "experimentalFeature/list") reply({data:[{name:"image_generation", enabled:mode !== "disabled"}]});
  if (method === "thread/start") reply({thread:{id:"own"}});
  if (method !== "turn/start") return;
  writeFileSync(process.env.CODEX_HOME+"/turn.json", JSON.stringify(params));
  reply({});
  const emit = (item, threadId="own") => send({method:"item/completed", params:{threadId,item}});
  const image = {type:"imageGeneration", status:"completed", result:"${png}"};
  emit(image, "unrelated");
  if (mode === "limit") emit({type:"imageGeneration",status:"failed",failure:{type:"usageLimitExceeded"}});
  else if (mode === "outside") emit({...image, result:"", savedPath:process.env.CODEX_HOME+"/other.png"});
  else if (mode === "invalid") emit({...image, result:"bm90IGFuIGltYWdl"});
  else if (mode === "path") emit({...image, result:"", savedPath:process.env.CODEX_HOME+"/generated_images/test.png"});
  else if (mode === "raw") send({method:"rawResponseItem/completed",params:{threadId:"own",item:{...image,type:"image_generation_call"}}});
  else if (mode === "text") emit({type:"agentMessage",text:"/tmp/image.png"});
  else emit(image);
  send({method:"turn/completed",params:{threadId:"own",turn:{status:"completed"}}});
});`, { mode: 0o700 });
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(home, { recursive: true, force: true }); });

describe("pictures through the ChatGPT sign-in", () => {
  it("saves a generated PNG and sends it back as a reference without touching the Image API", async () => {
    const egg = await newEgg(false);
    const fetcher = vi.fn<typeof fetch>();
    const needs = { egg, keys: {}, fetcher };
    const first = await askPicture(needs, { prompt: "A fox", style: "logo" });
    if (!("id" in first)) throw new Error("Expected a file");
    expect(first.source).toContain("ChatGPT");
    expect(readFileSync(join(egg.dir, "files", first.id))).toEqual(Buffer.from(png, "base64"));
    expect(egg.db.get("SELECT mime FROM files WHERE id = ?", first.id)).toMatchObject({ mime: "image/png" });
    vi.stubEnv("OPAL_TEST_IMAGE", "raw");
    await askPicture(needs, { prompt: "The fox goes home", style: "story", shape: "tall", like: [first.id] });
    const turn = JSON.parse(readFileSync(join(home, "turn.json"), "utf8"));
    expect(turn.input[0].text).toMatch(/The fox goes home[\s\S]*1024x1536/);
    expect(turn.input[1]).toEqual({ type: "image", url: `data:image/png;base64,${png}` });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each(["signed-out", "disabled", "unsupported"])("does not start a generation when %s", async (mode) => {
    vi.stubEnv("OPAL_TEST_IMAGE", mode);
    await expect(codexPicture("test", [])).rejects.toThrow(/No image model/);
  });

  it("can read a saved result inside Codex's generated images", async () => {
    vi.stubEnv("OPAL_TEST_IMAGE", "path");
    mkdirSync(join(home, "generated_images"));
    writeFileSync(join(home, "generated_images/test.png"), Buffer.from(png, "base64"));
    expect((await codexPicture("test", [])).format).toBe("png");
  });

  it("ignores files outside generated_images and rejects non-images", async () => {
    writeFileSync(join(home, "other.png"), Buffer.from(png, "base64"));
    vi.stubEnv("OPAL_TEST_IMAGE", "outside");
    await expect(codexPicture("test", [])).rejects.toThrow(/location/);
    vi.stubEnv("OPAL_TEST_IMAGE", "invalid");
    await expect(codexPicture("test", [])).rejects.toThrow(/unreadable/);
  });

  it("reports quota and ignores unrelated images and text paths", async () => {
    vi.stubEnv("OPAL_TEST_IMAGE", "limit");
    const egg = await newEgg(false);
    await expect(askPicture({ egg, keys: {}, fetcher: vi.fn<typeof fetch>() }, { prompt: "test" })).rejects.toThrow(/image limit/);
    expect(egg.db.get("SELECT COUNT(*) AS n FROM files")).toMatchObject({ n: 0 });
    vi.stubEnv("OPAL_TEST_IMAGE", "text");
    await expect(codexPicture("test", [])).rejects.toThrow(/no picture/);
  });
});
