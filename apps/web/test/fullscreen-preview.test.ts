import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("paints file and embed cards fullscreen and returns the live contents to the canvas", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome" }).catch((error: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(error.message)) throw error;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({ root, configFile: false, server: { host: "127.0.0.1", hmr: false } });
  try {
    await server.listen(0);
    const address = server.httpServer!.address();
    if (!address || typeof address !== "object") throw new Error("Missing fixture address");
    const tab = await browser.newPage();
    await tab.route("**/sample/about", r => r.fulfill({ json: { name: "sample.svg", mime: "image/svg+xml" } }));
    await tab.route("**/sample", r => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#512a81"/></svg>' }));
    for (const query of ["", "?embed"]) {
      await tab.goto(`http://127.0.0.1:${address.port}/test/fixtures/fullscreen-preview.html${query}`);
      const note = tab.frameLocator("iframe").getByRole("textbox", { name: "Note" });
      if (query) await note.fill("Keep this");
      await tab.getByRole("button", { name: "Full screen", exact: true }).click();
      await tab.getByRole("button", { name: "Exit full screen" }).waitFor();
      // Read a pixel from the actual screen. A blank fullscreen preview still has correct DOM and canvas pixels.
      const { width, height } = tab.viewportSize()!;
      const pixel = await tab.screenshot({ clip: { x: width / 2, y: height / 2, width: 1, height: 1 } });
      const rgb = await tab.evaluate(async (png) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const ctx = new OffscreenCanvas(1, 1).getContext("2d")!;
        ctx.drawImage(bitmap, 0, 0);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      }, pixel.toString("base64"));
      expect(rgb).toEqual([81, 42, 129, 255]);
      if (query) {
        expect(await note.inputValue()).toBe("Keep this");
        await tab.evaluate(() => document.exitFullscreen());
      } else {
        await tab.getByRole("button", { name: "Exit full screen" }).click();
      }
      await tab.locator("#card").getByRole("button", { name: "Full screen", exact: true }).waitFor();
      if (query) expect(await note.inputValue()).toBe("Keep this");
    }
  } finally {
    await browser.close();
    await server.close();
  }
});
