// Which build this worker is (plan/09-cloud-halves.md, "Updating the worker"). The deploy puts it in EGG_BUILD.
// A worker deployed some other way has none, and says so: Egg then offers to deploy it again.
export const buildOf = (env: { EGG_BUILD?: string }): string | null => env.EGG_BUILD?.trim() || null;

/** What GET /keys answers: the providers there is a key for, by name, and this worker's build. */
export const keysAnswer = (providers: string[], env: { EGG_BUILD?: string }): { providers: string[]; build: string | null } => ({ providers, build: buildOf(env) });
