// Where things live. Egg's code and the user's eggs are separate folders; keys sit in the user's home, owner-only.
import type { WorldModel } from "./world/local-model.ts";
import type { DecisionProvider } from "@egg/schema";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..", "..");
/**
 * There are two copies of Egg's code. The one in use is marked, and it alone works on the real eggs. Any other
 * copy is staging: it keeps its eggs and keys inside its own folder and listens on its own port, so trying a
 * change can never touch real data, and both can run at once.
 */
export const IN_USE = existsSync(join(ROOT, ".egg-in-use"));
const STAGING_DIR = join(ROOT, ".staging");
export const EGGS_HOME = process.env.EGG_HOME ?? (IN_USE ? join(homedir(), "Eggs") : join(STAGING_DIR, "eggs"));
export const CONFIG_DIR = process.env.EGG_CONFIG_DIR ?? (IN_USE ? join(homedir(), ".egg") : join(STAGING_DIR, "config"));
/** The voice models Egg fetched for this computer (models/store.ts). Staging keeps one set for every egg it tries. */
export const MODELS_DIR = process.env.EGG_MODELS_DIR ?? (IN_USE ? join(CONFIG_DIR, "models") : join(STAGING_DIR, "models"));
export const PORT = Number(process.env.EGG_PORT ?? (IN_USE ? 4317 : 4318));
/**
 * The agent programs Opal keeps up to date itself (plan/58-kept-programs.md). Outside `~/.egg`, which helpers'
 * sandbox may not read, since helpers run these programs.
 */
export const PROGRAMS_DIR = process.env.EGG_PROGRAMS_DIR ?? (!IN_USE ? join(STAGING_DIR, "programs")
  : process.platform === "darwin" ? join(homedir(), "Library", "Application Support", "Opal", "programs")
  : join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "opal", "programs"));
/**
 * Opal's own Codex folder (`CODEX_HOME`): its sign-in, settings and sessions, apart from the owner's `~/.codex`, so
 * helpers' runs never show in the Codex app. Staging keeps one for every test home, so it is signed in once.
 */
export const CODEX_HOME = process.env.EGG_CODEX_HOME ?? (IN_USE ? join(CONFIG_DIR, "codex") : join(STAGING_DIR, "codex"));
/** A deployment can provide a shared worker. Without one, each copy uses its configured network or its own cloud. */
export const SHARED_NETWORK = process.env.EGG_NETWORK_URL ?? "";

/** `claudeToken` is the owner's Claude subscription, as the one-year token `claude setup-token` prints. Cloud hatchlings use it. */
export type Keys = {
  decisionProvider?: DecisionProvider; jevKey?: string; clefAccountId?: string; clefToken?: string;
  openai?: string; judge?: string; cloudUrl?: string; cloudToken?: string; anthropic?: string; claudeToken?: string;
  /** The network this copy publishes to (plan/34-publishing.md). Unset, it is the shared one (`SHARED_NETWORK`). */
  networkUrl?: string;
  /** The owner's session on the network, and who it says they are. */
  networkToken?: string; networkAccount?: { id: string; name: string };
  /** This copy's key on the shared worker, made here, where its chat apps and apps live with no cloud of its own (cloud/reach.ts). `copyBegun` once something was kept there. */
  copyKey?: string; copyBegun?: boolean;
};

/** Which model does which job is configuration, not code. */
export type Settings = {
  egg: string | null;
  agent: "claude" | "codex" | "acp" | "fake";
  acpCommand?: string;
  worldModel?: WorldModel | null;
  /** What cloud hatchlings think with. Unset means whichever provider has a key. */
  cloudAgent?: "claude" | "codex";
  /** What hears the user: the hosted voice, or a detector and a transcriber on this computer that speak nothing. */
  ears: "live" | "local";
  /** Do the local ears answer aloud. `speakVoice` is which of the speaking model's voices. */
  speaks: boolean;
  speakVoice: string;
  /** `hear` is the model that turns speech into words for the local ears. */
  /** `reader` is the small model that reads the talk for what it has left behind. Unset means the agent's own small one. */
  /** `thinker` is Opal's model and `helper` every other hatchling's: a tier (low, medium, high, max) or a model id. Unset, Opal is on high (Opus) and a helper follows the work (runs/models.ts). */
  models: { voice: string; drawer: string; thinker: string | null; helper: string | null; reader?: string | null; judge: string; hear: string; speak: string };
  sandbox: boolean;
  /** A model at its limit may hand the work to another vendor's brain (runs/model-pick.ts). On unless turned off. */
  otherBrain?: boolean;
  /** Helpers think on the owner's own key, paid by use, not a subscription (runs/by-key.ts). */
  byKey?: boolean;
  /** Hatchlings' budgets apply only when the owner turns this on. Off by default: nothing is stopped for cost. */
  budget?: boolean;
  /**
   * Opal only delegates (the owner, 2026-11-30): it talks, plans and hands work to helpers, with no
   * tools to build, change data or split work into runs of its own. On in the app; tests that leave it out let it build.
   */
  delegateOnly?: boolean;
  /** Opal may use this computer's apps, through cua-driver (computer/driver.ts). Off unless the owner turns it on. */
  computer?: boolean;
  /** The heartbeat: every 15 minutes Opal glances over the egg on its small model. On unless turned off. */
  heartbeat?: boolean;
  /** The polish pass: every few hours, pictures of changed pages are looked at and their layout made nicer, unseen. On unless turned off. */
  polish?: boolean;
  /** What the owner asked to be called, in setup. Unset, it is this computer's name for them (you.ts). */
  owner?: string;
  /** Setup under way (plan/48-onboarding.md): the step it is on and the model chosen. Unset once it is over, and on a copy set up before it. */
  onboarding?: { step: number; model?: "claude" | "chatgpt" | "console" };
  /** Talking to Opal from a chat app. `on` once a bot is connected; `reads` are the collections its cloud half may see. */
  phone?: { on: boolean; reads: string[] };
};

const DEFAULTS: Settings = {
  egg: null,
  agent: (process.env.EGG_AGENT as Settings["agent"]) ?? "claude",
  ears: "live",
  speaks: true,
  speakVoice: "af_heart",
  models: { voice: "gpt-live-1.1", drawer: "gpt-6-luna", thinker: null, helper: null, judge: "gpt-6-luna", hear: "onnx-community/cohere-transcribe-03-2026-ONNX", speak: "onnx-community/Kokoro-82M-v1.0-ONNX" },
  sandbox: true,
  delegateOnly: true,
};

export const budgetOn = (s: Settings): boolean => s.budget === true;

/** What the local ears answer aloud with, or null when they answer in text only. */
export const speaksOf = (s: Settings): { model: string; voice: string } | null => (s.speaks === false || !s.models.speak ? null : { model: s.models.speak, voice: s.speakVoice ?? "af_heart" });

const file = (name: string) => join(CONFIG_DIR, name);

function read<T>(name: string, fallback: T): T {
  try { return { ...fallback, ...JSON.parse(readFileSync(file(name), "utf8")) }; } catch { return fallback; }
}

function write(name: string, value: unknown): void {
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(file(name), JSON.stringify(value, null, 2), { mode: 0o600 });
  chmodSync(file(name), 0o600);
}

export const loadKeys = (): Keys => ({ ...read<Keys>("keys.json", {}), ...(process.env.OPENAI_API_KEY ? { openai: process.env.OPENAI_API_KEY } : {}) });
export const saveKeys = (keys: Keys): void => write("keys.json", { ...read<Keys>("keys.json", {}), ...keys });
/** The words model Egg began with. A save wrote it into every settings file, so there it means "the default", not a choice. */
const FIRST_HEAR = "onnx-community/moonshine-base-ONNX";
export const loadSettings = (): Settings => {
  const s = read<Settings>("settings.json", DEFAULTS);
  const models = { ...DEFAULTS.models, ...s.models };
  return { ...s, models: models.hear === FIRST_HEAR ? { ...models, hear: DEFAULTS.models.hear } : models };
};
export const saveSettings = (patch: Partial<Settings>): Settings => { const next = { ...loadSettings(), ...patch }; write("settings.json", next); return next; };

export const eggDir = (name: string) => join(EGGS_HOME, name.replace(/[^A-Za-z0-9 _-]/g, "").trim() || "Workspace");
export const eggExists = (name: string) => existsSync(join(eggDir(name), "definition", "egg.json"));
