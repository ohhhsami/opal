// The daemon: owns the egg, runs hatchlings, serves the app. It listens on this machine only.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { SITES_HOST } from "@egg/schema";
import { App } from "./app.ts";
import { attachScreenProxy } from "./cloud/screen-proxy.ts";
import { attachTokenTerminal } from "./cloud/token-terminal.ts";
import { EGGS_HOME, IN_USE, PORT } from "./config.ts";
import { Router } from "./http/router.ts";
import { routes } from "./http/routes.ts";
import { offerLibraries } from "./make/libraries.ts";
import { onRelease } from "./release-watch.ts";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "web", "dist");
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".png": "image/png", ".woff2": "font/woff2", ".task": "application/octet-stream" };

/** Which build of the page this daemon serves: the name of its entry script, which changes with every build. */
export function webBuild(dir = WEB): string | null {
  try { return /assets\/(index-[\w-]+)\.js/.exec(readFileSync(join(dir, "index.html"), "utf8"))?.[1] ?? null; } catch { return null; }
}

export async function startDaemon(options: { port?: number; app?: App } = {}): Promise<{ app: App; port: number; close: () => Promise<void> }> {
  // Every agent the daemon starts can make documents, sheets, slides, PDFs and video with what Egg brings.
  offerLibraries();
  const app = options.app ?? new App();
  await app.boot();
  const router = new Router();
  routes(router, app);
  // A page left open across a release asks this when it reconnects, and loads itself again if the build is new.
  router.get("/api/build", async () => ({ build: webBuild() }));
  const server = createServer(async (req, res) => {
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
    if (await router.handle(req, res)) return;
    if (req.method !== "GET" || req.url?.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }).end('{"error":"Not found"}'); return; }
    const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = [join(WEB, path), join(WEB, "index.html")].find((f) => f.startsWith(WEB) && existsSync(f) && statSync(f).isFile());
    if (!file) { res.writeHead(404).end("Build the app first: pnpm build"); return; }
    // The page itself is always asked for again; its scripts are named by their content and never change.
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": extname(file) === ".html" ? "no-cache" : "public, max-age=31536000, immutable" });
    createReadStream(file).pipe(res);
  });
  const closeScreens = attachScreenProxy(server, app);
  const closeTokenTerminal = attachTokenTerminal(server);
  const port = options.port ?? PORT;
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { app, port, close: async () => { closeScreens(); closeTokenTerminal(); await new Promise((r) => server.close(r)); await app.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { app, port, close } = await startDaemon();
  console.log(`Egg ${IN_USE ? "in use" : "staging"} on http://127.0.0.1:${port} · eggs in ${EGGS_HOME}`);
  // A release changed the code this daemon runs on: become the new daemon, in the same terminal. The page reloads itself.
  const BUSY = ["queued", "running", "checking"];
  onRelease(join(WEB, "..", "..", "..", "release.json"), () => !app.services?.runs.running().some((r) => BUSY.includes(r.status)), () => {
    console.log("A release arrived. Starting again on it.");
    void Promise.race([close(), new Promise((r) => setTimeout(r, 5000))]).finally(() => process.execve?.(process.execPath, [process.execPath, ...process.execArgv, ...process.argv.slice(1)], process.env));
  });
  const quit = () => process.exit(0);
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);
}
