import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { HelperCharter } from "../src/views/HelperCharter.tsx";

const { helper } = vi.hoisted(() => ({
  helper: { kind: "researcher", job: "Research", approval: { auto: [], ask: [] },
    charter: { access: "My access settings.", levels: { "apps.read": "ask", signin: "ask" } } },
}));
vi.mock("@egg/blocks", () => ({ useEgg: () => ({ definition: { hatchlings: { h_mail: helper } } }) }));
vi.mock("../src/state.ts", () => ({ toast: vi.fn() }));
vi.mock("../src/api.ts", () => ({ post: vi.fn() }));

it("shows shared access separately from changes, payments and disabled sign-ins", () => {
  const render = () => renderToStaticMarkup(createElement(HelperCharter, { id: "h_mail" }));
  const initial = render();
  expect(initial).toContain("<b>Shared</b> Read connected apps, Use saved website sign-ins");
  expect(initial).toMatch(/<b>Asks<\/b> [^<]*Make changes in apps, Pay/);
  helper.charter.levels.signin = "never";
  const restricted = render();
  expect(restricted).toContain("<b>Shared</b> Read connected apps</span>");
  expect(restricted).toContain("<b>Never</b> Use saved website sign-ins");
});
