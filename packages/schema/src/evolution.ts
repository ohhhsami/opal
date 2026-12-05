// Workspace history includes the original lookup-only trials.
export type EvolutionArm = {
  set: "trial" | "holdout"; policy: "original" | "candidate"; passed: boolean;
  usd: number | null; tokens?: number | null; calls: number; checks?: Record<string, boolean>;
};
export type EvolutionTrial = {
  id: number; helper: string; agent: string; model: string; at: string; revision: string; instruction: string;
  status: "testing" | "active" | "rejected" | "interrupted" | "reverted" | "superseded";
  reason: string; evidence: EvolutionUse[]; arms: EvolutionArm[]; revertedAt?: string;
  parent?: number | null; generation?: number; title?: string; proposalUsd?: number | null;
};
export type EvolutionHistory = { trials: EvolutionTrial[] };
export type EvolutionUse = { id: string; at: string; request: string; status?: string; tokens?: number; actions?: Record<string, number> };
