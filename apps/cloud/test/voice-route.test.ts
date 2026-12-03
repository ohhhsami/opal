import { expect, it } from "vitest";
import { matchRoute } from "../src/routes.ts";

it("finds a voice note by its address, and only by GET", () => {
  const name = "0123456789abcdef0123456789abcdef";
  expect(matchRoute("GET", `/channel/line/voice/${name}.mp3`)).toMatchObject({ name: "channelVoice", params: { channel: "line", note: `${name}.mp3` } });
  expect(matchRoute("POST", `/channel/line/voice/${name}.mp3`)).toBeNull();
  expect(matchRoute("POST", "/channel/line")).toMatchObject({ name: "channelHook" });
});
