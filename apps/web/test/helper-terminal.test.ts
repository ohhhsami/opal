import type { CloudAgent, CloudModel, ModelCredential } from "@egg/schema";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("opens each helper on the main agent, respecting shared access and explicit sign-ins", async ({ skip }) => {
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: Error) => {
    if (!/executable doesn't exist|distribution .* is not found/i.test(e.message)) throw e;
    return null;
  });
  if (!browser) return skip();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const fixture = "test/fixtures/helper-terminal.html";
  const server = await createServer({ root, configFile: false, optimizeDeps: { entries: [fixture] }, server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await server.listen(0);
    const page = await browser.newPage({ viewport: { width: 380, height: 600 } });
    page.setDefaultTimeout(6000);
    let main: CloudAgent = "codex", shared: ModelCredential[] | null = ["claude-token"];
    let choice: CloudModel | undefined;
    const commands: string[] = [];
    await page.route("**/api/cloud/terminal", route => route.fulfill({ json: { main, shared, choice } }));
    await page.routeWebSocket("**/api/cloud/*/shell?*", socket => {
      const url = new URL(socket.url());
      commands.push([url.pathname.split("/")[3], url.searchParams.get("do") ?? "shell", url.searchParams.get("agent")].filter(Boolean).join(" "));
      socket.send(JSON.stringify({ type: "ready" }));
    });
    await page.goto(server.resolvedUrls!.local[0] + fixture, { timeout: 30000 });
    const show = (id: string, signedIn: CloudAgent[] | null, request?: CloudAgent) =>
      page.evaluate(({ id, signedIn, request }) => (window as any).show(id, signedIn && { signedIn }, request), { id, signedIn, request });
    const tabs = page.getByRole("group", { name: "Terminal" }).getByRole("button");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const active = async (name: string) => {
      await page.getByRole("button", { name, exact: true, pressed: true }).waitFor();
      expect(await tabs.allTextContents()).toEqual(main === "codex" ? ["ChatGPT", "Claude", "Shell"] : ["Claude", "ChatGPT", "Shell"]);
    };

    await show("h_first", ["codex"]);
    await active("ChatGPT");
    await button("Sign out").waitFor();
    await button("Claude").click();
    await page.getByText("Shared subscription").waitFor();
    expect(await page.locator(".terminal-frame").count()).toBe(0);
    expect(commands).toEqual([]);
    await button("Shell").click();
    await button("Live").waitFor();
    expect(commands).toEqual(["h_first shell"]);

    await show("h_second", null);
    await active("ChatGPT");
    expect(await page.locator(".terminal-frame").count()).toBe(0);
    await show("h_second", ["claude"]);
    await button("Live").waitFor();
    expect(commands.at(-1)).toBe("h_second sign-in codex");
    await page.getByText("Pip’s cloud computer").waitFor();
    await page.getByText("Sign in to ChatGPT (Codex CLI)").waitFor();
    await show("h_second", ["claude", "codex"]);
    await button("Sign out").click();
    await button("Live").waitFor();
    expect(commands.at(-1)).toBe("h_second sign-out codex");

    main = "claude";
    shared = ["openai", "anthropic"];
    await show("h_third", []);
    await active("Claude");
    await page.getByText("Anthropic API key · Shared").waitFor();
    await show("h_third", [], "codex");
    await active("ChatGPT");
    await button("Live").waitFor();
    expect(commands.at(-1)).toBe("h_third sign-in codex");

    shared = null;
    await show("h_fourth", []);
    await page.getByText("Connection unknown").waitFor();
    expect(await page.locator(".terminal-frame").count()).toBe(0);
    expect(commands).toHaveLength(4);

    main = "codex";
    shared = ["openai"];
    choice = { agent: "codex", access: "subscription" };
    await show("h_new", []);
    await button("Live").waitFor();
    expect(commands.at(-1)).toBe("h_new sign-in codex");
    await page.getByText("OpenAI API key · Shared").waitFor();
    await page.getByText("Sign in to ChatGPT (Codex CLI)").waitFor();

    choice = { agent: "codex", access: "key" };
    await show("h_key", []);
    await page.getByText("OpenAI API key · Shared").waitFor();
    await button("Sign in to ChatGPT").waitFor();
    expect(await page.locator(".terminal-frame").count()).toBe(0);
    shared = [];
    await show("h_missing", ["codex"]);
    await button("Add OpenAI API key").waitFor();
    expect(await page.locator(".terminal-frame").count()).toBe(0);
    expect(commands).toHaveLength(5);
  } finally {
    await browser.close();
    await server.close();
  }
});
