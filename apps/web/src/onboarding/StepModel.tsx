// Step one of setup: what Opal thinks with (plan/48-onboarding.md). Each way in has a strength and a price, and
// its card says both; a subscription that is signed in already is the one chosen. Signing in is the maker's own
// program in a terminal, in a pop-up; Opal only asks it whether it is signed in, then asks it one short question.
import { useCallback, useEffect, useState } from "react";
import { post } from "../api.ts";
import { TerminalView } from "../views/TerminalView.tsx";
import { Bullet, type Option, Options } from "./Bullet.tsx";
import type { GlyphState } from "./glyphs.ts";
import { Popup } from "./Popup.tsx";
import type { Checked, ModelChoice, SetupState, StepProps } from "./state.ts";

/** Neither subscription is the better one: each says what it is best at and what it costs. Paying by use is last. */
export const MODELS: readonly Option<ModelChoice>[] = [
  { id: "claude", label: "Claude", pro: "Carries on to your cloud computer", con: "Pictures and live voice need OpenAI" },
  { id: "chatgpt", label: "ChatGPT", pro: "Best pictures and live voice", con: "Cloud computers sign in again" },
  { id: "console", label: "API", pro: "No subscription needed", con: "Paid by use, costs more" },
];
export const WORDS: Record<ModelChoice, { tool: string; signIn: string; terminal: string }> = {
  claude: { tool: "Claude Code is installed.", signIn: "Sign in with your Claude subscription.", terminal: "/api/claude/terminal" },
  chatgpt: { tool: "Codex is installed.", signIn: "Sign in with your ChatGPT subscription.", terminal: "/api/chatgpt/terminal?do=in" },
  console: { tool: "Claude Code is installed.", signIn: "Sign in to the Anthropic Console, paid by use.", terminal: "/api/claude/terminal?do=console" },
};

/** Is the model that was picked signed in, the way that was picked. */
const signedInOf = (s: SetupState): boolean =>
  s.model === "chatgpt" ? s.chatgpt.signedIn : s.model === "claude" ? s.claude.signIn?.how === "subscription" : !!s.claude.signIn && s.claude.signIn.how !== "subscription";

/** Sign-ins that have answered already, so going back a step does not ask again. */
const answered = new Set<string>();

export function StepModel({ state, refresh, choose, report }: StepProps) {
  const model = state.model;
  const words = WORDS[model];
  const installed = model === "chatgpt" ? state.chatgpt.installed : state.claude.installed;
  const signIn = state.claude.signIn;
  const signedIn = signedInOf(state);
  /** Signed in to Claude Code, but not the way that was picked. */
  const other = model !== "chatgpt" && !!signIn && !signedIn;
  const plan = model === "claude" && signedIn ? signIn?.plan ?? "Signed in" : signedIn ? "Signed in" : other ? (model === "claude" ? "Signed in to the Console" : "Signed in with a subscription") : null;

  const [terminal, setTerminal] = useState<{ n: number; open: boolean }>({ n: 0, open: false });
  const key = `${model}:${signIn?.how ?? ""}`;
  const [reply, setReply] = useState<{ key: string; busy: boolean; result: Checked | null }>({ key, busy: false, result: answered.has(key) ? { ok: true } : null });
  const mine = reply.key === key ? reply : { key, busy: false, result: answered.has(key) ? ({ ok: true } as Checked) : null };

  const ask = () => {
    setReply({ key, busy: true, result: null });
    void post<Checked>("/api/onboarding/reply").then((r) => r, (e: Error): Checked => ({ ok: false, reason: e.message })).then((result) => {
      if (result.ok) answered.add(key);
      setReply((now) => (now.key === key ? { key, busy: false, result } : now));
    });
  };
  // Asked once, as soon as there is a sign-in to ask.
  useEffect(() => { if (installed && signedIn && !answered.has(key)) ask(); }, [installed, signedIn, key]);
  // A terminal belongs to the choice it was opened for.
  useEffect(() => setTerminal((t) => ({ n: t.n, open: false })), [model]);

  /** The pop-up is shut, and who is signed in is asked again. */
  const shut = useCallback(() => { setTerminal((t) => ({ n: t.n, open: false })); void refresh().catch(() => undefined); }, [refresh]);

  const answers = signedIn && mine.result?.ok === true;
  const count = (installed ? 1 : 0) + (signedIn ? 1 : 0) + (answers ? 1 : 0);
  useEffect(() => report(count / 3), [count, report]);

  const second: GlyphState = !installed ? "idle" : signedIn ? "done" : "active";
  const third: GlyphState = !signedIn ? "idle" : answers ? "done" : mine.result && !mine.result.ok ? "failed" : "active";
  return (
    <>
      <Options value={model} options={MODELS} onChange={(id) => void choose({ model: id })} />
      <ul className="onb-bullets">
        <Bullet glyph="terminal" state={installed ? "done" : "failed"} text={words.tool} note={installed ? "Built into Opal, nothing to do" : "Missing. Install Opal again."} />
        <Bullet glyph="person" state={second} text={words.signIn} note={plan}
          action={!installed || signedIn ? null : other ? "Switch" : "Sign in"} onAction={() => setTerminal((t) => ({ n: t.n + 1, open: true }))} />
        <Bullet glyph="spark" state={third} text="Opal answers." note={mine.result && !mine.result.ok ? mine.result.reason : null} busy={mine.busy}
          action={signedIn && mine.result && !mine.result.ok ? "Try again" : null} onAction={ask} />
      </ul>
      {terminal.open && (
        <Popup title="Sign in" onClose={shut}>
          <TerminalView url={words.terminal} session={`setup:${model}:${terminal.n}`} onEnded={() => void refresh().then((now) => { if (signedInOf(now)) setTerminal((t) => ({ n: t.n, open: false })); }, () => undefined)} />
        </Popup>
      )}
    </>
  );
}
