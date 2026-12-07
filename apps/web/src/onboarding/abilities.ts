// Who does what, decided before setup moves on (plan/48-onboarding.md): thinking, a limit, the cloud computer,
// pictures and the voice, each with the choices this Mac's sign-ins allow. Labels only (E16). Made pictures come
// from an OpenAI key, never from a plan; live voice too, unless the ChatGPT sign-in opens it (Codex's check).
import type { GlyphName } from "./glyphs.ts";
import type { ModelChoice, SetupState } from "./state.ts";

export type RoleId = "think" | "limit" | "cloud" | "pictures" | "voice";
/** One choice of a role. `off` says why it cannot be chosen now. */
export type Choice = { id: string; label: string; off?: string };
export type Role = { id: RoleId; glyph: GlyphName; label: string; value: string; choices: Choice[]; note?: string; warn?: string };

const KEY = "Needs an OpenAI key";

/** Plans whose limits are small enough to say so. */
const SMALL: Record<ModelChoice, readonly string[]> = { claude: [], chatgpt: ["Free", "Go"], console: [] };

/** Claude's Free plan has no Claude Code: Pro is the lowest plan that does. */
export const claudeFree = (s: SetupState): boolean => s.model === "claude" && s.claude.signIn?.how === "subscription" && s.claude.signIn.plan === "Free";

/** The plan's name for the chosen model, as it reads on a label. */
export function planOf(s: SetupState): string {
  if (s.model === "console") return "Paid by use";
  const plan = s.model === "claude" ? s.claude.signIn?.plan : s.chatgpt.plan;
  return `${s.model === "claude" ? "Claude" : "ChatGPT"}${plan ? ` ${plan}` : ""}`;
}

/** Whether each way of thinking is signed in on this Mac, and if not, why. */
function whyNot(s: SetupState, m: ModelChoice): string | undefined {
  const c = s.claude.signIn;
  if (m === "chatgpt") return s.chatgpt.signedIn ? undefined : "Not signed in";
  if (m === "claude") return c?.how !== "subscription" ? "Not signed in" : c.plan === "Free" ? "Not on Free" : undefined;
  return s.anthropic || s.openai ? undefined : "No key";
}

/** Live voice opens with an OpenAI key, or on a ChatGPT sign-in that includes it. */
export const liveOpen = (s: SetupState): boolean => s.openai || !!s.chatgpt.live;

/** The other maker, for work that meets a limit. */
const otherOf = (m: ModelChoice): ModelChoice => (m === "chatgpt" ? "claude" : "chatgpt");
const NAME: Record<ModelChoice, string> = { claude: "Claude", chatgpt: "ChatGPT", console: "API" };

export function rolesOf(s: SetupState, o: { otherBrain?: boolean; cloudAgent?: "claude" | "codex" | null }): Role[] {
  const plan = s.model === "claude" ? s.claude.signIn?.plan : s.model === "chatgpt" ? s.chatgpt.plan : null;
  const small = !!plan && SMALL[s.model].includes(plan);
  const other = otherOf(s.model), otherOff = whyNot(s, other);
  /** By key, an OpenAI key alone thinks with Codex (plan/05-agent-runtime.md). */
  const codex = s.model === "chatgpt" || (s.model === "console" && s.openai && !s.anthropic);
  const cloud = o.cloudAgent ? (o.cloudAgent === "codex" ? "chatgpt" : "claude") : codex ? "chatgpt" : "claude";
  const roles: Role[] = [
    { id: "think", glyph: "spark", label: "Thinking", value: s.model, note: planOf(s), ...(small ? { warn: "Small limits" } : {}),
      choices: (["claude", "chatgpt", "console"] as const).map((m) => ({ id: m, label: NAME[m], off: whyNot(s, m) })) },
    { id: "limit", glyph: "back", label: "At a limit", value: o.otherBrain !== false && !otherOff ? "other" : "wait",
      choices: [{ id: "other", label: NAME[other], off: otherOff }, { id: "wait", label: "Wait" }] },
    { id: "cloud", glyph: "cloud", label: "Cloud", value: cloud, note: cloud === "claude" ? "One token for all" : s.openai ? "Key for all" : "Signs in on each",
      choices: [{ id: "claude", label: "Claude" }, { id: "chatgpt", label: "ChatGPT" }] },
    { id: "pictures", glyph: "apps", label: "Pictures", value: s.openai ? "made" : "found",
      choices: s.openai ? [{ id: "made", label: "Made and found" }] : [{ id: "found", label: "Found" }, { id: "made", label: "Made too", off: KEY }] },
    { id: "voice", glyph: "wave", label: "Voice", value: liveOpen(s) ? s.ears : "local",
      choices: [{ id: "local", label: "On this Mac" }, { id: "live", label: "Live", ...(liveOpen(s) ? {} : { off: KEY }) }] },
  ];
  // Paid by use has no plan limit to meet.
  return s.model === "console" ? roles.filter((r) => r.id !== "limit") : roles;
}
