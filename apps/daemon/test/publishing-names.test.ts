import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("keeps the old publishing filename out of product messages and helper instructions", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const paths = globSync([
    "apps/{daemon/src,web/src,cloud/src,cloud/frame,cloud/world}/**/*.{ts,tsx,html}",
    "apps/daemon/skills/**/*.md",
    "packages/{schema,checker,blocks}/src/**/*.{ts,tsx}",
  ], { cwd: root });
  const matches = paths.flatMap(path =>
    readFileSync(join(root, path), "utf8").split("\n")
      .filter(line => line.includes("egg.site.json"))
      .map(() => path));
  expect(matches).toEqual(["packages/schema/src/publish.ts"]);
});
