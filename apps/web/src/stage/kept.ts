// What the voice on this computer runs on comes through Egg, which fetches each file from outside once and keeps
// it in its own folder (plan/25-local-ears.md, Kept models). Imported first in a worker, before its libraries:
// they take hold of `fetch` as they load.
const OUTSIDE = /^https:\/\/(huggingface\.co|cdn\.jsdelivr\.net)\//;

/** Where Egg serves what would have come from outside. Anything else is left as it is. */
export const kept = (url: string, origin: string = self.location.origin): string => url.replace(OUTSIDE, (_all, host: string) => `${origin}/api/models/${host}/`);

const outside = globalThis.fetch.bind(globalThis);
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  if (typeof input === "string" || input instanceof URL) return outside(kept(String(input)), init);
  const to = kept(input.url);
  return outside(to === input.url ? input : new Request(to, input), init);
}) as typeof fetch;
