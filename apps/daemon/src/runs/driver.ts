// Egg does not own an agent loop. A driver starts a coding agent the user already has, gives it a job,
// and turns its events into Egg's one event vocabulary.
import type { RunEvent } from "@egg/schema";
import type { z } from "zod";

export type EggTool = {
  name: string;
  description: string;
  shape: Record<string, z.ZodType>;
  readOnly?: boolean;
  /** One quiet line for the activity display, e.g. "reading your orders". */
  label: (args: Record<string, unknown>) => string;
  handler: (args: Record<string, unknown>) => Promise<string>;
};

export type DriveOptions = {
  run: string;
  cwd: string;
  brief: string;
  prompt: string;
  tools: EggTool[];
  model?: string | null;
  /** Resume an earlier session in the same folder, so the conversation continues. */
  resume?: string | null;
  signal: AbortSignal;
  onEvent: (event: RunEvent) => void;
  /** May the agent edit files in its working folder. */
  writes: boolean;
  /** Hosts the run may reach beyond the model provider. */
  network: string[];
  skills?: string;
  sandbox: boolean;
  maxTokens: number;
};

export type DriveResult = { ok: boolean; text: string; tokens: number; session?: string | null; error?: string; overBudget?: boolean };

export interface AgentDriver {
  readonly name: string;
  available(): Promise<{ ok: boolean; detail: string }>;
  drive(options: DriveOptions): Promise<DriveResult>;
}
