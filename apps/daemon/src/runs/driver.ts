// Egg does not own an agent loop. A driver starts a coding agent the user already has, gives it a job,
// and turns its events into Egg's one event vocabulary.
import type { RunEvent, SpendBilling } from "@egg/schema";
import type { z } from "zod";

export type EggTool = {
  name: string;
  description: string;
  shape: Record<string, z.ZodType>;
  readOnly?: boolean;
  /** One quiet line for the activity display, e.g. "reading your orders". */
  label: (args: Record<string, unknown>) => string;
  /** `showImage` shows a picture with the answer; PNG unless `mime` says otherwise. */
  handler: (args: Record<string, unknown>, showImage?: (img: Buffer, mime?: string) => void) => Promise<string>;
};

/** Both local agent adapters see the same text and any rendered preview from this invocation. */
export async function toolResponse(tool: EggTool, args: Record<string, unknown>) {
  const images: { type: "image"; mimeType: string; data: string }[] = [];
  try {
    const text = await tool.handler(args, (img, mime) => images.push({ type: "image", mimeType: mime ?? "image/png", data: img.toString("base64") }));
    return { content: [{ type: "text" as const, text }, ...images] };
  } catch (error) {
    return { content: [{ type: "text" as const, text: `Error: ${(error as Error).message}` }], isError: true };
  }
}

export type DriveOptions = {
  run: string;
  cwd: string;
  brief: string;
  prompt: string;
  /** A local render to inspect in the same message as the prompt. */
  image?: Buffer;
  /** Equivalent evidence for adapters that only accept text. */
  imageFallback?: string;
  tools: EggTool[];
  model?: string | null;
  /** How hard to think, where the agent offers a choice: low is the least it offers, high the most. Unset keeps its own default. */
  /** A text response with no tools. Claude also limits the session to one turn. With `web: true`, only web search and reading pages. */
  textOnly?: boolean;
  /** An isolated evolution session with only its supplied simulation tools. */
  evolutionTrial?: boolean;
  effort?: "low" | "medium" | "high";
  /** Resume an earlier session in the same folder, so the conversation continues. */
  resume?: string | null;
  /** Keep a compatible adapter ready after an interactive turn. */
  keepWarm?: boolean;
  signal: AbortSignal;
  onEvent: (event: RunEvent) => void;
  /** May the agent edit files in its working folder. */
  writes: boolean;
  /** Hosts the run may reach beyond the model provider. */
  network: string[];
  /** The hatchling's internet scope: the whole web, these hosts only, or none. With any, it may read the web. */
  web?: boolean | string[];
  /** Exact user attachments the agent may read outside its working folder. */
  readableFiles?: string[];
  /** The workspace's kept files, including results delivered on earlier turns. */
  savedFilesDir?: string;
  skills?: string;
  sandbox: boolean;
  maxTokens: number;
};

/** What one model used in a drive. `usd` is the agent's own figure, when it gives one. `billed` says whether a subscription covered it. */
export type DriveUsage = { model?: string | null; input: number; output: number; cacheRead: number; cacheWrite: number; usd?: number | null; billed: SpendBilling };

/** `sessionTotals`: `usage` is the session's running total, earlier turns of a resumed session included. */
/** `limit`: the run stopped at a model limit, which holds until then (runs/limits.ts). */
export type DriveResult = { ok: boolean; text: string; tokens: number; session?: string | null; error?: string; overBudget?: boolean; usage?: DriveUsage[]; sessionTotals?: boolean; limit?: { scope: string; until: string; why?: "signed-out" | "plan" } };

export interface AgentDriver {
  readonly name: string;
  available(): Promise<{ ok: boolean; detail: string }>;
  close?(): Promise<void>;
  drive(options: DriveOptions): Promise<DriveResult>;
}
