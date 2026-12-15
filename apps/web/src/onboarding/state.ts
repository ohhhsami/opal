// What setup knows, as the daemon tells it (apps/daemon/src/onboarding.ts, plan/48-onboarding.md).
import type { Act } from "@egg/shell/genesis";
import type { Status } from "../App.tsx";

export type ModelChoice = "claude" | "chatgpt" | "console";
export type SetupState = {
  /** The step setup is on, 0 to 3. */
  step: number;
  model: ModelChoice;
  claude: { installed: boolean; signIn: { how: "subscription" | "console" | "other"; plan: string | null } | null };
  /** `live`: the ChatGPT sign-in opens live voice, so it needs no OpenAI key. */
  chatgpt: { installed: boolean; signedIn: boolean; plan: string | null; images?: boolean; live?: boolean };
  ears: "live" | "local";
  openai: boolean;
  anthropic: boolean;
  cloud: boolean;
  workspace: string | null;
  name: string | null;
};
export type Checked = { ok: true } | { ok: false; reason: string };

/** What every step is handed. */
export type StepProps = {
  state: SetupState;
  status: Status;
  /** Asks the daemon again how setup stands. */
  refresh: () => Promise<SetupState>;
  /** Saves a choice, and gives how setup stands after it. */
  choose: (choice: { model?: ModelChoice; ears?: "live" | "local" }) => Promise<SetupState>;
  /** How much of the step is done, 0 to 1. The scene follows it. */
  report: (share: number) => void;
  /** How loud the voice is, 0 to 1, for the scene. */
  level: (v: number) => void;
  /** Opal acts something out, once, in the scene. */
  show: (what: Act) => void;
  onStatus: (s: Status) => void;
};
