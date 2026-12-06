// The three pages a private link has of its own: the door, a helper's screen, and the end. plan/52-private-links.md.
import { UNKEPT } from "./relay.ts";

const safe = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const HEADERS: Record<string, string> = {
  ...UNKEPT,
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
};

/** Opal's mark as the app draws it (apps/web/src/views/OpalBrand.tsx), in the colours of the first launch. */
const LOGO = `<svg class="logo" aria-hidden="true" viewBox="0 0 24 24" fill="none"><defs><clipPath id="opal"><circle cx="12" cy="12" r="10"/></clipPath></defs><g clip-path="url(#opal)"><circle cx="12" cy="12" r="10" fill="#4256fa"/><path d="M1 16C5 20 9 18 12 13S16 3 22 5V24H1Z" fill="#c360fb"/><path d="M1 13C5 7 11 10 15 7S16 1 14 0H0Z" fill="#4cd3fa"/><path d="M4 23C10 20 12 20 17 19S21 16 23 13V24H4Z" fill="#fb74c6"/><path d="M5.5 10.5C6.2 7.6 8.4 5.5 11.2 5" stroke="white" stroke-opacity=".76" stroke-width="1.5" stroke-linecap="round"/></g></svg>`;
/** A link with a cross on it: Fluent UI System Icons (MIT), link_dismiss, filled, on the 20 grid, like the rest of the network's icons. */
const ENDED = `<span class="ended" aria-hidden="true"><svg viewBox="0 0 20 20" fill="currentColor"><path d="M14 4a4 4 0 0 1 3.52 5.9q-.63-.42-1.36-.64.33-.56.34-1.26a2.5 2.5 0 0 0-2.34-2.5H12a.75.75 0 0 1-.1-1.5H14M8 4a.75.75 0 0 1 .1 1.5H6a2.5 2.5 0 0 0-.16 5H8a.75.75 0 0 1 .1 1.5H6a4 4 0 0 1-.2-8H8M6.25 7.25h7.5a.75.75 0 0 1 .1 1.5h-7.6a.75.75 0 0 1-.1-1.5zM19 14.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-2.73-1.06a.5.5 0 0 0-.7-.7l-1.07 1.05-1.06-1.06a.5.5 0 0 0-.7.7l1.05 1.07-1.06 1.06a.5.5 0 0 0 .7.7l1.07-1.05 1.06 1.06a.5.5 0 0 0 .7-.7l-1.05-1.07z"/></svg></span>`;

function page(status: number, title: string, body: string, headers: Record<string, string> = {}): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>${safe(title)}</title><link rel="stylesheet" href="/_egg/egg.css"><link rel="stylesheet" href="/_egg/link.css"></head><body>${body}</body></html>`;
  return new Response(html, { status, headers: { ...HEADERS, ...headers } });
}

/** The door. Opening it is a press, so that a chat app's preview of the address opens nothing. */
export const doorPage = (name: string): Response =>
  page(200, name, `<main class="card">${LOGO}<h1>${safe(name)}</h1><form method="post"><button class="go" type="submit">Open</button></form><p class="note">5 minutes</p></main>`);

/** A helper's screen, with the time left and Done. The script is frame/link.ts. */
export const screenPage = (name: string): Response =>
  page(200, name, `<div id="screen"></div><div class="bar link-bar"><span id="left"></span><button id="keys" class="quiet" type="button">Keyboard</button><button id="done" class="go" type="button">Done</button></div><p id="say" class="note link-say"></p><input id="typed" class="link-typed" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false"><script type="module" src="/_egg/link.js"></script>`);

export const endedPage = (headers: Record<string, string> = {}): Response =>
  page(404, "Opal", `<main class="card">${ENDED}<h1>This link has ended</h1></main>`, headers);
