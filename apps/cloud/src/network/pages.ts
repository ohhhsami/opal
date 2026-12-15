// The two pages the network serves itself: signing in, and the frame round a published thing. Their scripts and
// look are static files in public/_egg, built from frame/.
import type { Account, Site } from "@egg/schema";

const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const inline = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

const shell = (title: string, head: string, body: string, sheet = "egg.css"): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="/_egg/${sheet}">${head}</head><body>${body}</body></html>`;

export function accountPage(account: Account | null): string {
  return shell("Opal Account", '<meta name="color-scheme" content="light dark"><link rel="icon" href="/_egg/opal.svg" type="image/svg+xml">', `
    <main class="account-card" aria-labelledby="account-title">
      <div class="account-studio" aria-hidden="true"><div class="account-orb"><canvas></canvas></div></div>
      <div class="account-panel">
        <div class="account-brand"><span class="account-mark" aria-hidden="true"><canvas></canvas></span>Opal</div>
        <div id="account"></div>
      </div>
    </main>
    <script type="application/json" id="egg">${inline({ account })}</script>
    <script type="module" src="/_egg/account.js"></script>`, "account.css");
}

export function framePage(site: Site | null): string {
  if (!site) return shell("Opal", "", `<main class="card"><h1>Nothing here</h1></main>`);
  const head = `<meta property="og:title" content="${esc(site.title)}"><meta name="description" content="${esc(site.about)}">`;
  return shell(site.title, head, `<div id="frame"></div><script type="application/json" id="egg">${inline({ site: site.id })}</script><script type="module" src="/_egg/frame.js"></script>`);
}
