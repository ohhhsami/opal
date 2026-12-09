// The daemon: owns the egg, runs hatchlings, serves the app. It listens on this machine only.
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { SITES_HOST } from "@egg/schema";
import { App } from "./app.ts";
import { attachScreenProxy, SCREEN_PATH } from "./cloud/screen-proxy.ts";
import { siteReader } from "./data/read-rendered.ts";
import { setSiteReader } from "./data/search-sites.ts";
import { attachTokenTerminal, TERMINAL_PATH } from "./cloud/token-terminal.ts";
import { attachChatgptTerminal, CHATGPT_PATH } from "./runs/codex-sign-in.ts";
import { attachClaudeTerminal, CLAUDE_PATH } from "./runs/claude-sign-in.ts";
import { CODEX_HOME, CONFIG_DIR, EGGS_HOME, IN_USE, loadKeys, PORT } from "./config.ts";
import { Router } from "./http/router.ts";
import { routes } from "./http/routes.ts";
import { onboardingRoutes } from "./onboarding.ts";
import { programRoutes } from "./programs/routes.ts";
import { computerRoutes, computerWanted } from "./computer/here.ts";
import { keepProgramsCurrent } from "./programs/update.ts";
import { sendFile } from "./http/send.ts";
import { ownApi, setOwnApi } from "./http/self.ts";
import { Mobile } from "./mobile/mobile.ts";
import { mobileRoutes } from "./mobile/routes.ts";
import { networkOf } from "./publish/network.ts";
import { keepRunning } from "./keep-running.ts";
import { offerLibraries } from "./make/libraries.ts";
import { onRelease } from "./release-watch.ts";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "web", "dist");
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".png": "image/png", ".woff2": "font/woff2", ".task": "application/octet-stream" };

/** Which build of the page this daemon serves: the name of its entry script, which changes with every build. */
export function webBuild(dir = WEB): string | null {
  try { return /assets\/(index-[\w-]+)\.js/.exec(readFileSync(join(dir, "index.html"), "utf8"))?.[1] ?? null; } catch { return null; }
}

const BUSY = ["queued", "running", "checking"];

export async function startDaemon(options: { port?: number; app?: App } = {}): Promise<{ app: App; port: number; close: () => Promise<void> }> {
  // Every agent the daemon starts can make documents, sheets, slides, PDFs and video with what Egg brings.
  offerLibraries();
  // Every Codex the daemon starts (helpers, sign-in, plan, voice) keeps to Opal's own folder. A test names its own.
  if (!process.env.VITEST) { mkdirSync(CODEX_HOME, { recursive: true, mode: 0o700 }); process.env.CODEX_HOME = CODEX_HOME; }
  // Opal keeps Claude Code current itself (programs/update.ts): the copies it starts never replace themselves.
  process.env.DISABLE_AUTOUPDATER = "1";
  const app = options.app ?? new App();
  let awake = false;
  const router = new Router();
  routes(router, app);
  onboardingRoutes(router, app);
  programRoutes(router, () => !app.services?.runs.running().some((r) => BUSY.includes(r.status)));
  computerRoutes(router);
  // Phones paired with this Mac reach it through its room on the network: plan/57-phone-app.md.
  const phones = new Mobile({ dir: CONFIG_DIR, network: () => networkOf(loadKeys()) || null, base: () => ownApi()?.base ?? null });
  mobileRoutes(router, phones);
  // A page left open across a release asks this when it reconnects, and loads itself again if the build is new.
  router.get("/api/build", async () => ({ build: webBuild() }));
  // The owner asks again after putting right whatever kept the egg from opening.
  router.post("/api/wake", async () => { if (!app.services) await app.wake(); return app.status(); });
  const serve = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    // Only this machine may talk to the daemon, and only as itself: a web page elsewhere cannot reach in.
    const host = (req.headers.host ?? "").split(":")[0];
    // Websites a hatchling made are served from their own origin on this machine: there, only their files.
    if (host === SITES_HOST) {
      if (req.method !== "GET" || !req.url?.startsWith("/api/site/")) { res.writeHead(403).end(); return; }
    } else {
      if (!["localhost", "127.0.0.1", "[::1]"].includes(host!)) { res.writeHead(403).end(); return; }
      const origin = req.headers.origin;
      if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) { res.writeHead(403).end(); return; }
    }
    // Listening comes before the egg is open: until it is, the page is told to ask again in a moment.
    if (!awake && req.url?.startsWith("/api/")) { res.writeHead(503, { "content-type": "application/json", "retry-after": "1" }).end('{"error":"Starting"}'); return; }
    if (await router.handle(req, res)) return;
    if (req.method !== "GET" || req.url?.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }).end('{"error":"Not found"}'); return; }
    const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = [join(WEB, path), join(WEB, "index.html")].find((f) => f.startsWith(WEB) && existsSync(f) && statSync(f).isFile());
    if (!file) { res.writeHead(404).end("Build the app first: pnpm build"); return; }
    // The page itself is always asked for again; its scripts are named by their content and never change.
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": extname(file) === ".html" ? "no-cache" : "public, max-age=31536000, immutable" });
    sendFile(file, res);
  };
  // Whatever one request trips over ends that request. Nothing asked of the daemon can stop it.
  const server = createServer((req, res) => void serve(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(400, { "content-type": "application/json" });
    res.end('{"error":"Bad request"}');
  }));
  // A connection being made into a socket has no listener for errors of its own: one that is reset must not be
  // the daemon's end. One for an address nobody serves is closed, not left open.
  server.on("upgrade", (req, socket) => {
    socket.on("error", () => undefined);
    let path = "";
    try { path = new URL(req.url ?? "/", "http://x").pathname; } catch { /* nobody's */ }
    if (![SCREEN_PATH, TERMINAL_PATH, CHATGPT_PATH, CLAUDE_PATH].some((p) => p.test(path))) socket.destroy();
  });
  const closeScreens = attachScreenProxy(server, app);
  const closeTokenTerminal = attachTokenTerminal(server);
  const closeChatgptTerminal = attachChatgptTerminal(server);
  const closeClaudeTerminal = attachClaudeTerminal(server);
  const port = options.port ?? PORT;
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", () => { server.off("error", reject); resolve(); }); });
  server.on("error", (e) => console.error("Opal: the server reported", e));
  const forgetOwnApi = setOwnApi(router, (server.address() as { port: number }).port);
  phones.start();
  // The port is this daemon's before it touches the egg: a second copy started by mistake stops at the line
  // above, and never tidies up, commits in or marks as interrupted the work of the one already running.
  // A website page built by its scripts is read in Chrome for search, from this daemon's own address. Not under test.
  if (!process.env.VITEST) setSiteReader(siteReader((server.address() as { port: number }).port, SITES_HOST));
  await app.wake();
  awake = true;
  return { app, port, close: async () => { phones.stop(); forgetOwnApi(); closeScreens(); closeTokenTerminal(); closeChatgptTerminal(); closeClaudeTerminal(); await new Promise((r) => server.close(r)); await app.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  keepRunning(join(CONFIG_DIR, "trouble.log"));
  const { app, port, close } = await startDaemon().catch((e: NodeJS.ErrnoException) => {
    console.error(e.code === "EADDRINUSE" ? `Opal is already running on http://127.0.0.1:${PORT}.` : `Opal could not start: ${e.stack ?? e.message}`);
    process.exit(1);
  });
  console.log(`Opal ${IN_USE ? "in use" : "staging"} on http://127.0.0.1:${port} · workspaces in ${EGGS_HOME}`);
  // A release changed the code this daemon runs on: become the new daemon, in the same terminal. The page reloads itself.
  const idle = () => !app.services?.runs.running().some((r) => BUSY.includes(r.status));
  // Claude Code and Codex stay current without a release (plan/54-kept-programs.md), and cua-driver while computer use is on.
  keepProgramsCurrent(idle, (id) => id === "cua-driver" && computerWanted());
  onRelease(join(WEB, "..", "..", "..", "release.json"), idle, () => {
    console.log("A release arrived. Starting again on it.");
    void Promise.race([close(), new Promise((r) => setTimeout(r, 5000))]).finally(() => {
      // Becoming the new daemon either happens or ends this one, which says so: never a daemon left up that serves nothing.
      try { process.execve?.(process.execPath, [process.execPath, ...process.execArgv, ...process.argv.slice(1)], process.env); } catch (e) { console.error("Opal could not start again on the release", e); }
      console.error("Start Opal again to run the release.");
      process.exit(1);
    });
  });
  const quit = () => process.exit(0);
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);
}
