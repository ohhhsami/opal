// Setup, a step at a time (plan/48-onboarding.md): the model, the voice, connections, the owner's name. Each
// step is checked for real before the next opens, and these answer before a workspace exists. Where setup has
// got to is kept in settings, so a reload carries on from there.
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import type { App } from "./app.ts";
import { CONFIG_DIR, loadKeys, loadSettings, saveKeys, saveSettings, type Settings } from "./config.ts";
import { bundledClaude } from "./cloud/token-terminal.ts";
import { HttpError, type Router } from "./http/router.ts";
import { type ClaudeSignIn, claudeReplies, claudeSignIn, reasonOf } from "./runs/claude-sign-in.ts";
import { bundledCodex, codexSignIn } from "./runs/codex-sign-in.ts";
import { called } from "./you.ts";

/** The workspace setup makes. The owner never names it: it is the one there is. */
export const FIRST_WORKSPACE = "Home";
export const MODELS = ["claude", "chatgpt", "console"] as const;
export type ModelChoice = (typeof MODELS)[number];
type Checked = { ok: true } | { ok: false; reason: string };

export type Onboarding = {
  /** The step setup is on, 0 to 3. */
  step: number;
  model: ModelChoice;
  claude: { installed: boolean; signIn: ClaudeSignIn };
  chatgpt: { installed: boolean; signedIn: boolean };
  ears: Settings["ears"];
  openai: boolean;
  cloud: boolean;
  workspace: string | null;
  name: string | null;
};

/**
 * What is chosen before the owner chooses. A subscription that is signed in already comes first, either maker's:
 * neither is better. Paying by use costs more, so it is chosen only when it is the one sign-in there is.
 */
export function firstModel(claude: ClaudeSignIn, chatgpt: boolean, codex = false): ModelChoice {
  const subscribed = claude?.how === "subscription";
  if (subscribed && chatgpt) return codex ? "chatgpt" : "claude";
  if (subscribed) return "claude";
  if (chatgpt || codex) return "chatgpt";
  return claude ? "console" : "claude";
}

const stepOf = (value: unknown): number => Math.min(3, Math.max(0, Math.floor(Number(value)) || 0));

export async function onboardingState(app: App): Promise<Onboarding> {
  const settings = loadSettings(), keys = loadKeys();
  const [signIn, chatgpt] = await Promise.all([claudeSignIn(), codexSignIn()]);
  return {
    step: stepOf(settings.onboarding?.step),
    model: settings.onboarding?.model ?? firstModel(signIn, chatgpt === "chatgpt", settings.agent === "codex"),
    claude: { installed: !!bundledClaude(), signIn },
    chatgpt: { installed: !!bundledCodex(), signedIn: chatgpt === "chatgpt" },
    ears: settings.ears ?? "live",
    openai: !!keys.openai,
    cloud: !!(keys.cloudUrl && keys.cloudToken),
    workspace: app.services?.egg.name ?? null,
    name: await called(),
  };
}

const codexReplies = (): Promise<Checked> => new Promise((resolve) => {
  const base = bundledCodex();
  if (!base) return resolve({ ok: false, reason: "Codex is missing" });
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  execFile(base[0]!, [...base.slice(1), "exec", "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "Reply with the one word: ready"], { timeout: 90_000, cwd: CONFIG_DIR }, (error, out, err) => {
    if (!error && String(out).trim()) return resolve({ ok: true });
    resolve({ ok: false, reason: reasonOf(`${out}\n${err}`, error?.killed === true) });
  });
});

/** Does OpenAI take this key. Asked of OpenAI itself, with the key and nothing else. */
export async function openaiTakes(key: string, fetcher: typeof fetch = fetch): Promise<Checked> {
  if (!/^sk-[\w-]{16,}$/.test(key)) return { ok: false, reason: "That is not an OpenAI key" };
  try {
    const res = await fetcher("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
    if (res.ok) return { ok: true };
    return { ok: false, reason: res.status === 401 ? "OpenAI did not accept that key" : res.status === 429 ? "OpenAI says this key is out of credit" : `OpenAI answered ${res.status}` };
  } catch {
    return { ok: false, reason: "Could not reach OpenAI" };
  }
}

export function onboardingRoutes(r: Router, app: App, o: { fetcher?: typeof fetch } = {}): void {
  const keep = (patch: Partial<NonNullable<Settings["onboarding"]>>): void => { saveSettings({ onboarding: { step: 0, ...loadSettings().onboarding, ...patch } }); };

  r.get("/api/onboarding", async () => onboardingState(app));

  /** Where setup has got to, and the two choices it makes: what thinks, and what hears. */
  r.post("/api/onboarding", async (c) => {
    const body = await c.body<{ step?: unknown; model?: unknown; ears?: unknown }>();
    if (body.step !== undefined) keep({ step: stepOf(body.step) });
    if (body.model !== undefined) {
      if (!MODELS.includes(body.model as ModelChoice)) throw new HttpError(400, "No such model");
      keep({ model: body.model as ModelChoice });
      saveSettings({ agent: body.model === "chatgpt" ? "codex" : "claude" });
    }
    if (body.ears !== undefined) {
      if (body.ears !== "live" && body.ears !== "local") throw new HttpError(400, "No such voice");
      saveSettings({ ears: body.ears });
    }
    if (body.model !== undefined || body.ears !== undefined) app.services?.reconfigure();
    return onboardingState(app);
  });

  /** One short question to the chosen model, as it is signed in now. */
  r.post("/api/onboarding/reply", async (): Promise<Checked> => {
    const agent = app.services?.driver.name ?? loadSettings().agent;
    // Asked from Opal's own folder, so no project's instructions come along.
    if (agent === "claude") { mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 }); return claudeReplies(CONFIG_DIR); }
    if (agent === "codex") return codexReplies();
    const there = await (app.services?.driver.available() ?? Promise.resolve({ ok: agent === "fake", detail: "" }));
    return there.ok ? { ok: true } : { ok: false, reason: there.detail || "No answer" };
  });

  /** A key is kept only once OpenAI has taken it. */
  r.post("/api/onboarding/openai", async (c): Promise<Checked> => {
    const key = String((await c.body<{ key?: unknown }>()).key ?? "").trim();
    const checked = await openaiTakes(key, o.fetcher);
    if (checked.ok) { saveKeys({ openai: key }); app.services?.reconfigure(); }
    return checked;
  });

  /** The workspace, made unasked: channels and apps are connected to one. */
  r.post("/api/onboarding/workspace", async () => {
    keep({});
    return app.services ? app.status() : app.setup({ name: FIRST_WORKSPACE });
  });

  /** The name the owner gave, and setup is over. */
  r.post("/api/onboarding/finish", async (c) => {
    const name = String((await c.body<{ name?: unknown }>()).name ?? "").trim().slice(0, 40);
    if (!name) throw new HttpError(400, "A name is needed");
    saveSettings({ owner: name, onboarding: undefined });
    return app.services ? app.status() : app.setup({ name: FIRST_WORKSPACE });
  });
}
