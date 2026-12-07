// Renders opal.svg to opal.icns, the Mac app's icon. Run after changing the SVG: pnpm --filter @egg/desktop icon
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const here = import.meta.dirname;
const work = mkdtempSync(join(tmpdir(), "opal-icon-"));
const set = join(work, "opal.iconset");
mkdirSync(set);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await page.setContent(`<body style="margin:0;background:transparent">${readFileSync(join(here, "opal.svg"), "utf8")}</body>`);
  await page.screenshot({ path: join(work, "1024.png"), omitBackground: true, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
} finally { await browser.close(); }
for (const size of [16, 32, 128, 256, 512]) {
  for (const [scale, suffix] of [[1, ""], [2, "@2x"]]) {
    execFileSync("sips", ["-z", String(size * scale), String(size * scale), join(work, "1024.png"), "--out", join(set, `icon_${size}x${size}${suffix}.png`)], { stdio: "ignore" });
  }
}
execFileSync("iconutil", ["-c", "icns", set, "-o", join(here, "opal.icns")]);
execFileSync("cp", [join(work, "1024.png"), join(here, "opal.png")]);
rmSync(work, { recursive: true, force: true });
console.log(join(here, "opal.icns"));
