// The decision provider and the public state of its credentials in setup and Settings.
export const DECISION_APIS = { openai: "OpenAI Decisions", clef: "Cloudflare Clef", jev: "TypeSafe Jev" } as const;
export type DecisionProvider = keyof typeof DECISION_APIS;
export type DecisionInput = { provider: DecisionProvider; key?: string; accountId?: string };
export type DecisionStatus = { provider: DecisionProvider; saved: Record<DecisionProvider, boolean>; accountId: string };
