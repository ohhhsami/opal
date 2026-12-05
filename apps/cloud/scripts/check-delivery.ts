// Staging acceptance checks against a running local Worker, using two independent visitors.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { visitorPublish } from "./visitor-publish.ts";
const { chromium } = createRequire(new URL("../../daemon/package.json", import.meta.url))("playwright-core") as typeof import("playwright-core");

export async function checkDelivery(base: string, bearer: Record<string,string>) {
  const menu = await visitorPublish(base, bearer, { source: "page:p_menu", title: "Online menu", visibility: "private" }, {
    "index.html": '<h1>Online menu</h1><form role="search"><input type="search" name="dish"><button>Find a dish</button></form>',
  });
  const publishedMenu = await menu.publish();
  const address = base + "/s/" + publishedMenu.id;
  assert.equal((await fetch(address)).status, 200);
  assert.match(await (await fetch(address + "/r/" + publishedMenu.revision + "/index.html")).text(), /Find a dish/);
  console.log("ok   private menu with a search form opens at its published address");
  const form = '<form><input id="entry"><button>Save</button></form><script>document.querySelector("form").onsubmit=e=>{e.preventDefault();egg.mine.set("entry",{text:document.querySelector("input").value})}</script>';
  const settings = { source: "file:form", title: "Visitor form", login: "egg", verify: { fill: { "#entry": "reading" }, click: "button", stored: { key: "entry", value: { text: "reading" } } } };
  const good = await visitorPublish(base, bearer, settings, { "index.html": form });
  await good.publish();
  const bad = await visitorPublish(base, bearer, settings, { "index.html": form.replace('egg.mine.set("entry"', 'egg.mine.set("wrong"') });
  await assert.rejects(bad.ready(), /did not save/);
  assert.equal((await bad.step("verified")).status, 409);
  assert.equal((await bad.step("commit")).status, 409);
  const held = await visitorPublish(base, bearer, { ...settings, visibility: "public" }, { "index.html": form });
  await held.ready();
  const post = (path: string, body: unknown, method = "POST") => fetch(base + path, { method, headers: { ...bearer, "content-type":"application/json" }, body: JSON.stringify(body) });
  assert.equal((await post("/sites/hold", { source: settings.source, until: new Date(Date.now()+86400000).toISOString() })).status, 200);
  assert.equal((await held.step("commit")).status, 409);
  console.log("ok   visitor submission, broken candidate and owner privacy decision");
  const game = { source: "page:p_game", title: "Squares", topics: ["games"], together: true, gameRules: { cells: [{ prefix:"square:", emptyOnly:true, values:["red","blue"] }] } };
  const files = { "index.html": "<h1>Squares</h1>" };
  const first = await visitorPublish(base, bearer, game, files);
  const site = await first.publish();
  assert.equal((await post("/sites/" + site.id, { edit: "anyone" }, "PATCH")).status, 200);
  const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
  try {
    async function visitor() {
      const page = await browser.newPage();
      await page.addInitScript(() => {
        const Native = WebSocket;
        window.WebSocket = class extends Native {
          constructor(url: string, protocols?: string | string[]) { super(url, protocols); (window as any).connection = this; }
          override send(data: Parameters<WebSocket["send"]>[0]) {
            if (typeof data === "string" && JSON.parse(data.startsWith("{") ? data : "{}").type === "move") (window as any).lastMove = data;
            super.send(data);
          }
        };
      });
      await page.goto(base + "/s/" + site.id + "#room=testtable");
      const surface = page.frameLocator("iframe.site").locator("body");
      await surface.waitFor();
      const move = (key: string, value: string) => surface.evaluate(async (_, {key,value}) => (window as any).egg.room.move([{key:"square:" + key,after:value}]), {key,value});
      // The action protocol starts after the server has sent its snapshot.
      await page.waitForFunction(() => (window as any).connection?.readyState === WebSocket.OPEN);
      await surface.evaluate(async () => { await (window as any).egg.user(); });
      return { page, move, surface };
    }
    const [a,b] = await Promise.all([visitor(),visitor()]);
    assert.deepEqual(await Promise.all([a.move("a","red"), b.move("b","blue")]), [true,true]);
    assert.equal(await a.surface.evaluate(() => (window as any).egg.room.move([{key:"square:a",before:"red",after:"blue"}])), false);
    const contest = await Promise.all([a.move("c","red"), b.move("c","blue")]);
    assert.equal(contest.filter(Boolean).length,1);
    await a.page.evaluate(() => (window as any).connection.close());
    const next = await visitorPublish(base, bearer, game, { "index.html": "<h1>New game</h1>" });
    await next.publish();
    await a.page.waitForFunction(() => (window as any).connection?.readyState === WebSocket.OPEN);
    await a.page.evaluate(() => (window as any).connection.send((window as any).lastMove));
    const late = await visitor();
    assert.equal(await late.surface.locator("h1").innerText(), "Squares");
    for (const v of [a,b,late]) {
      await v.surface.evaluate(async () => {
        const state = (window as any).egg.room.state;
        if (!state.get("square:c")) await new Promise<void>(resolve => { const off = state.on(() => { if (state.get("square:c")) { off(); resolve(); } }); });
      }, undefined, {timeout:5000});
      const cells = await v.surface.evaluate(() => (window as any).egg.room.state.all());
      assert.deepEqual(cells, { "square:a": "red", "square:b": "blue", "square:c": contest[0] ? "red":"blue" });
    }
    console.log("ok   independent players, contested move, reconnect, replay and revision pin");
  } finally { await browser.close(); }
}
