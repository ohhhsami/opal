// Setup, a step at a time (plan/48-onboarding.md): the model, the voice, connections, the owner's name. Each
// step is checked for real before the next opens, and these answer before a workspace exists. Where setup has
// got to is kept in settings, so a reload carries on from there.
import { EggFile, serialise } from "@egg/schema";
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import type { App } from "./app.ts";
import { CONFIG_DIR, loadKeys, loadSettings, saveKeys, saveSettings, type Settings } from "./config.ts";
import { bundledClaude } from "./cloud/token-terminal.ts";
import { HttpError, type Router } from "./http/router.ts";
import { type ClaudeSignIn, claudeReplies, claudeSignIn, reasonOf } from "./runs/claude-sign-in.ts";
import { keyEnv, keyedAgent } from "./runs/by-key.ts";
import { codexAccess } from "./runs/codex-account.ts";
import { codexLive } from "./runs/codex-live.ts";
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
  /** `plan` is the ChatGPT plan's name, when Codex says which. `live`: the sign-in opens live voice, so no key is needed. */
  chatgpt: { installed: boolean; signedIn: boolean; plan: string | null; images: boolean; live: boolean };
  ears: Settings["ears"];
  openai: boolean;
  /** An Anthropic key is saved: with the OpenAI key, what the API card thinks with. */
  anthropic: boolean;
  cloud: boolean;
  workspace: string | null;
  name: string | null;
};

/**
 * What is chosen before the owner chooses. A subscription that is signed in already comes first, either maker's:
 * neither is better. Paying by use costs more, so it is chosen only when it is the one sign-in there is.
 */
export function firstModel(claude: ClaudeSignIn, chatgpt: boolean, codex = false): ModelChoice {
  // Claude's Free plan has no Claude Code, so it is not a subscription to start on.
  const subscribed = claude?.how === "subscription" && claude.plan !== "Free";
  if (subscribed && chatgpt) return codex ? "chatgpt" : "claude";
  if (subscribed) return "claude";
  if (chatgpt || codex) return "chatgpt";
  return claude ? "console" : "claude";
}

const stepOf = (value: unknown): number => Math.min(3, Math.max(0, Math.floor(Number(value)) || 0));

export async function onboardingState(app: App): Promise<Onboarding> {
  const settings = loadSettings(), keys = loadKeys();
  const [signIn, chatgpt] = await Promise.all([claudeSignIn(), codexSignIn()]);
  // Asking whether the sign-in opens live voice can take a while the first time. Setup is not held up for
  // it: the answer is kept, and the next look at setup has it.
  const live = (): Promise<boolean> => keys.openai ? Promise.resolve(false) : Promise.race([codexLive(), new Promise<boolean>((r) => setTimeout(r, 6000, false))]);
  const [access, opens] = chatgpt === "chatgpt" ? await Promise.all([codexAccess(), live()]) : [{ plan: null, images: false }, false];
  return {
    step: stepOf(settings.onboarding?.step),
    model: settings.onboarding?.model ?? firstModel(signIn, chatgpt === "chatgpt", settings.agent === "codex"),
    claude: { installed: !!bundledClaude(), signIn },
    chatgpt: { installed: !!bundledCodex(), signedIn: chatgpt === "chatgpt", ...access, live: opens },
    ears: settings.ears ?? "live",
    openai: !!keys.openai,
    anthropic: !!keys.anthropic,
    cloud: !!(keys.cloudUrl && keys.cloudToken),
    workspace: app.services?.egg.name ?? null,
    name: await called(),
  };
}

const codexReplies = (): Promise<Checked> => new Promise((resolve) => {
  const base = bundledCodex();
  if (!base) return resolve({ ok: false, reason: "Codex is missing" });
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  const child = execFile(base[0]!, [...base.slice(1), "exec", "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "Reply with the one word: ready"], { timeout: 90_000, cwd: CONFIG_DIR, env: { ...process.env, ...keyEnv("codex") } }, (error, out, err) => {
    if (!error && String(out).trim()) return resolve({ ok: true });
    resolve({ ok: false, reason: reasonOf(`${out}\n${err}`, error?.killed === true) });
  });
  // Codex reads more of the prompt from a piped stdin until it ends, so it is ended at once.
  child.stdin?.end();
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

/** Does Anthropic take this key. Asked of Anthropic itself, with the key and nothing else. */
export async function anthropicTakes(key: string, fetcher: typeof fetch = fetch): Promise<Checked> {
  if (!/^sk-ant-[\w-]{16,}$/.test(key)) return { ok: false, reason: "That is not an Anthropic key" };
  try {
    const res = await fetcher("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(15_000) });
    if (res.ok) return { ok: true };
    return { ok: false, reason: res.status === 401 ? "Anthropic did not accept that key" : res.status === 429 ? "Anthropic says this key is at its limit" : `Anthropic answered ${res.status}` };
  } catch {
    return { ok: false, reason: "Could not reach Anthropic" };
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
      // The API card thinks on a saved key; a subscription keeps keys out of the helpers' way (runs/by-key.ts).
      const byKey = body.model === "console";
      saveSettings({ byKey, agent: byKey ? keyedAgent(loadKeys()) : body.model === "chatgpt" ? "codex" : "claude" });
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
    if (agent === "claude") { mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 }); return claudeReplies(CONFIG_DIR, undefined, keyEnv("claude")); }
    if (agent === "codex") return codexReplies();
    const there = await (app.services?.driver.available() ?? Promise.resolve({ ok: agent === "fake", detail: "" }));
    return there.ok ? { ok: true } : { ok: false, reason: there.detail || "No answer" };
  });

  /** A key is kept only once its maker has taken it. With thinking by key, the maker that thinks may change. */
  for (const [maker, takes] of [["openai", openaiTakes], ["anthropic", anthropicTakes]] as const) {
    r.post(`/api/onboarding/${maker}`, async (c): Promise<Checked> => {
      const key = String((await c.body<{ key?: unknown }>()).key ?? "").trim();
      const checked = await takes(key, o.fetcher);
      if (!checked.ok) return checked;
      saveKeys({ [maker]: key });
      if (loadSettings().byKey) saveSettings({ agent: keyedAgent(loadKeys()) });
      app.services?.reconfigure();
      return checked;
    });
  }

  /** The workspace, made unasked: channels and apps are connected to one. */
  r.post("/api/onboarding/workspace", async () => {
    keep({});
    return app.services ? app.status() : app.setup({ name: FIRST_WORKSPACE });
  });

  /** The name the owner gave, and setup is over. The look picked beside it goes to the workspace's egg.json. */
  r.post("/api/onboarding/finish", async (c) => {
    const body = await c.body<{ name?: unknown; theme?: unknown }>();
    const name = String(body.name ?? "").trim().slice(0, 40);
    if (!name) throw new HttpError(400, "A name is needed");
    const theme = body.theme === undefined ? null : EggFile.shape.theme.unwrap().partial().safeParse(body.theme);
    if (theme && !theme.success) throw new HttpError(400, "That look is not one Opal has");
    saveSettings({ owner: name, onboarding: undefined });
    const status = app.services ? app.status() : await app.setup({ name: FIRST_WORKSPACE });
    const egg = app.services?.egg.definition.egg;
    if (theme?.success && egg) await app.services!.egg.store.userEdit([{ path: "egg.json", content: serialise({ ...egg, theme: { ...egg.theme, ...theme.data } }) }], "Choose the look");
    return status;
  });
}
