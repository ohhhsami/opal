// Step one of setup: what Opal thinks with (plan/48-onboarding.md). Each way in has a strength and a price, and
// its card says both; a subscription that is signed in already is the one chosen. Signing in is the maker's own
// program in a terminal, in a pop-up; Opal only asks it whether it is signed in, then asks it one short question.
// The API card takes keys instead, one box per maker as Settings has them; either key is enough to think on.
import { useCallback, useEffect, useState } from "react";
import { post } from "../api.ts";
import { TerminalView } from "../views/TerminalView.tsx";
import { claudeFree, planOf } from "./abilities.ts";
import { Bullet, type Option, Options } from "./Bullet.tsx";
import type { GlyphState } from "./glyphs.ts";
import { KeyBullet } from "./KeyBullet.tsx";
import { Popup } from "./Popup.tsx";
import type { Checked, ModelChoice, SetupState, StepProps } from "./state.ts";

/** Neither subscription is the better one: each says what it is best at and what it costs. Paying by use is last. */
export const MODELS: readonly Option<ModelChoice>[] = [
  { id: "claude", label: "Claude", pro: "Carries on to your cloud computer", con: "Needs Pro or Max" },
  { id: "chatgpt", label: "ChatGPT", pro: "Works on every plan, Free too", con: "Cloud computers sign in again" },
  { id: "console", label: "API", pro: "No subscription needed", con: "Paid by use, costs more" },
];
export const WORDS: Record<"claude" | "chatgpt", { tool: string; signIn: string; terminal: string }> = {
  claude: { tool: "Claude Code is installed.", signIn: "Sign in with your Claude subscription.", terminal: "/api/claude/terminal" },
  chatgpt: { tool: "Codex is installed.", signIn: "Sign in with your ChatGPT subscription.", terminal: "/api/chatgpt/terminal?do=in" },
};
/** The API card's boxes, in Settings' order. */
export const KEYS = [{ maker: "openai", text: "OpenAI key." }, { maker: "anthropic", text: "Anthropic key." }] as const;

/** Is the model that was picked ready, the way that was picked: signed in, or a key saved. */
const signedInOf = (s: SetupState): boolean =>
  s.model === "chatgpt" ? s.chatgpt.signedIn : s.model === "claude" ? s.claude.signIn?.how === "subscription" : s.anthropic || s.openai;

/** Sign-ins that have answered already, so going back a step does not ask again. */
const answered = new Set<string>();

export function StepModel({ state, refresh, choose, report }: StepProps) {
  const model = state.model;
  const byKey = model === "console";
  const words = WORDS[model === "chatgpt" ? "chatgpt" : "claude"];
  /** By key, Claude Code thinks on an Anthropic key, and Codex on an OpenAI key alone. */
  const installed = model === "chatgpt" || (byKey && !state.anthropic && state.openai) ? state.chatgpt.installed : state.claude.installed;
  const signIn = state.claude.signIn;
  /** Claude's Free plan signs in, but has no Claude Code: it counts as not signed in. */
  const free = model === "claude" && claudeFree(state);
  const signedIn = signedInOf(state) && !free;
  /** Signed in to Claude Code, but not with a subscription. */
  const other = model === "claude" && !!signIn && !signedIn;
  const plan = free ? "No Claude Code on Free. Needs Pro or Max." : signedIn ? planOf(state) : other ? "Signed in to the Console" : null;

  const [terminal, setTerminal] = useState<{ n: number; open: boolean }>({ n: 0, open: false });
  const key = byKey ? `console:${state.anthropic ? "a" : ""}${state.openai ? "o" : ""}` : `${model}:${signIn?.how ?? ""}`;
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
  const count = byKey ? (signedIn ? 2 : 0) + (answers ? 1 : 0) : (installed ? 1 : 0) + (signedIn ? 1 : 0) + (answers ? 1 : 0);
  useEffect(() => report(count / 3), [count, report]);

  const second: GlyphState = !installed ? "idle" : signedIn ? "done" : free ? "failed" : "active";
  const third: GlyphState = !signedIn ? "idle" : answers ? "done" : mine.result && !mine.result.ok ? "failed" : "active";
  return (
    <>
      <Options value={model} options={MODELS} onChange={(id) => void choose({ model: id })} />
      <ul className="onb-bullets">
        {byKey ? KEYS.map((k) => <KeyBullet key={k.maker} maker={k.maker} keyed={state[k.maker]} refresh={refresh} text={k.text} open />) : (
          <>
            <Bullet glyph="terminal" state={installed ? "done" : "failed"} text={words.tool} note={installed ? "Built into Opal, nothing to do" : "Missing. Install Opal again."} />
            <Bullet glyph="person" state={second} text={words.signIn} note={plan}
              action={!installed || signedIn ? null : other ? "Switch" : "Sign in"} onAction={() => setTerminal((t) => ({ n: t.n + 1, open: true }))} />
          </>
        )}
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
