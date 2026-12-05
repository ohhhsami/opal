import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("turns one personal view at the scroll edge with wheel or touch input", async ({ skip }) => {
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_BROWSERS_PATH ? undefined : "chrome"}).catch((e:Error) => {
    if (/executable doesn't exist|distribution .* is not found/i.test(e.message)) return null;
    throw e;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../",import.meta.url));
  const server = await createServer({ root,configFile:false,server:{host:"127.0.0.1",port:0,hmr:false} });
  try {
    await server.listen(0);
    const address=server.httpServer!.address();
    if (!address || typeof address==="string") throw Error("Missing fixture address");
    const tab=await browser.newPage({viewport:{width:500,height:650},hasTouch:true});
    await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/view-swipes.html`);
    const title=(name:string)=>tab.getByRole("heading",{name,exact:true});
    const scroll=tab.locator("article");
    await tab.mouse.move(240,580); // Blank studio below Mission Control.
    await tab.mouse.wheel(0,90);
    await title("Calendar").waitFor();
    await tab.mouse.wheel(0,120);
    expect(await scroll.evaluate(el=>el.scrollTop)).toBe(0);
    await tab.waitForTimeout(220);
    await tab.mouse.move(180,150);
    await tab.mouse.wheel(0,135);
    await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    await title("Calendar").waitFor();
    await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight});
    await tab.waitForTimeout(220);
    await tab.mouse.wheel(0,150);
    await title("Folders").waitFor();
    const session=await tab.context().newCDPSession(tab);
    async function swipe(start:number,end:number,x=180) {
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y:start}]});
      for(let i=1;i<=5;i++) {
        await session.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:start+(end-start)*i/5}]});
      }
      await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }
    await swipe(120,260);
    await title("Calendar").waitFor();
    await swipe(120,230);
    await title("Calendar").waitFor();
    await scroll.evaluate(el=>{el.scrollTop=0});
    await tab.waitForTimeout(300);
    await swipe(120,260);
    await title("Mission Control").waitFor();
    await swipe(320,140,460); // Outside the page on the studio background.
    await title("Calendar").waitFor();
    await scroll.evaluate(el => { el.scrollLeft=100; });
    await tab.mouse.move(180,150);
    await tab.mouse.wheel(-150,0);
    await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBe(0);
    await title("Calendar").waitFor();
    await tab.waitForTimeout(230);
    await tab.mouse.wheel(-100,0);
    await title("Published").waitFor();
    await tab.waitForTimeout(230);
    await tab.mouse.wheel(120,0);
    await title("Calendar").waitFor();
    await tab.waitForTimeout(230);
    await tab.locator("nav").hover();
    await tab.mouse.wheel(0,-140);
    await tab.waitForTimeout(240);
    await title("Calendar").waitFor();
    await tab.mouse.move(460,160); // Right margin beside Calendar.
    await tab.mouse.wheel(0,-140);
    await title("Mission Control").waitFor();
  } finally {await browser.close();await server.close();}
},60000);
