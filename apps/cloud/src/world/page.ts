// The world's page. Its script and look are static files in public/_egg, built from world/.
export function worldPage(request: Request): string {
  const mode = request.headers.get("sec-fetch-dest") === "iframe" ? new URL(request.url).searchParams.get("appearance") : null;
  const appearance = mode === "light" || mode === "dark" ? ` data-egg-mode="${mode}"` : "";
  return `<!doctype html><html lang="en"${appearance}><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Everyone</title><link rel="stylesheet" href="/_egg/world.css"></head><body data-loading>
  <canvas id="world" aria-label="The world"></canvas><div id="ui" inert></div>
  <div class="loader" role="status" aria-label="Loading world"><canvas class="loader-orb" aria-hidden="true"></canvas></div>
  <script type="module" src="/_egg/world.js"></script></body></html>`;
}
