// Connected catalog apps and their MCP tools (plan/58-connections.md).
export type SourceApp = { app: string; name: string; logo: string | null; stamp?: string };
/** One argument of an action. `about` is the source's own words for it, cut short. */
export type SourceArg = { key: string; type: string; required: boolean; about: string };
/**
 * One thing a hatchling can do in an app. `reads` is true only when the source marks it as reading and nothing
 * else: everything else changes something and is asked for each time.
 */
export type SourceAction = { stamp?: string; action: string; app: string; appName: string; name: string; does: string; args: SourceArg[]; reads: boolean };
/** What an action gave back, as JSON text, or what went wrong in the source's words. */
export type SourceRan = { ok: boolean; data: string };
