// A screen's page with its places filled from its state (plan/36-own-worlds.md): `{{state.path}}`,
// `{{#if state.x}}..{{/if}}` and `{{#eq state.x "v"}}..{{/eq}}`. No script, no loops: a page that shows what the
// state says. Pure.

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** What a dotted path leads to. `state.score` and `score` are the same place. */
export function read(state: Record<string, unknown>, path: string): unknown {
  let at: unknown = { state, ...state };
  for (const key of path.split(".")) {
    if (at === null || typeof at !== "object" || !Object.prototype.hasOwnProperty.call(at, key)) return undefined;
    at = (at as Record<string, unknown>)[key];
  }
  return at;
}

/** A state with one place in it set, by dotted path. `state.` in front is left off. Nothing of the old one is changed. */
export function written(state: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const keys = path.replace(/^state\./, "").split(".").filter((k) => k && k !== "__proto__" && k !== "constructor" && k !== "prototype");
  if (keys.length === 0) return state;
  const out: Record<string, unknown> = { ...state };
  let at = out;
  keys.forEach((key, i) => {
    if (i === keys.length - 1) { at[key] = value; return; }
    const next = at[key];
    const inner: Record<string, unknown> = next !== null && typeof next === "object" && !Array.isArray(next) ? { ...(next as Record<string, unknown>) } : {};
    at[key] = inner;
    at = inner;
  });
  return out;
}

function literal(text: string): unknown {
  const quoted = /^"([^"]*)"$|^'([^']*)'$/.exec(text);
  if (quoted) return quoted[1] ?? quoted[2];
  if (text === "true") return true;
  if (text === "false") return false;
  if (text === "null") return null;
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : text;
}

const PATH = "[A-Za-z0-9_.-]+";
// Innermost blocks first: a block with no other block's opening inside it.
const IF = new RegExp(`\\{\\{#if\\s+(${PATH})\\s*\\}\\}((?:(?!\\{\\{#(?:if|eq)\\b)[\\s\\S])*?)\\{\\{/if\\}\\}`, "g");
const EQ = new RegExp(`\\{\\{#eq\\s+(${PATH})\\s+("[^"]*"|'[^']*'|[^\\s}]+)\\s*\\}\\}((?:(?!\\{\\{#(?:if|eq)\\b)[\\s\\S])*?)\\{\\{/eq\\}\\}`, "g");
const VALUE = new RegExp(`\\{\\{\\s*(${PATH})\\s*\\}\\}`, "g");

/** The page with every place filled. Values go in as text, never as markup. */
export function fill(html: string, state: Record<string, unknown>): string {
  let out = html;
  for (let pass = 0; pass < 24; pass += 1) {
    const next = out
      .replace(EQ, (_all, path: string, want: string, inner: string) => (read(state, path) === literal(want) ? inner : ""))
      .replace(IF, (_all, path: string, inner: string) => (read(state, path) ? inner : ""));
    if (next === out) break;
    out = next;
  }
  return out.replace(VALUE, (_all, path: string) => {
    const value = read(state, path);
    if (value === undefined || value === null) return "";
    return escape(typeof value === "object" ? JSON.stringify(value) : String(value));
  });
}
