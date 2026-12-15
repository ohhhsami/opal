// Setup with nothing behind it (plan/48-onboarding.md): the same sheet over the same scene, at `?rehearse`.
// Every bullet is done by pressing it, one at a time, so the scene can be watched moving with each. Nothing is
// signed in to, fetched, heard or saved, and it can be gone through any number of times.
import type { Act } from "@egg/shell/genesis";
import { useEffect, useRef, useState } from "react";
import { Bullet, type Option, Options } from "./Bullet.tsx";
import type { GlyphName } from "./glyphs.ts";
import type { SetupState } from "./state.ts";
import { LINKS, SHOWS } from "./StepLinks.tsx";
import { KEYS, MODELS, WORDS } from "./StepModel.tsx";
import { VOICES } from "./StepVoice.tsx";

/** One bullet: its sign, its sentence, why and what to take care over, what its button says, whether a voice is heard while it is done, and what Opal acts out when it is. */
type Line = { glyph: GlyphName; text: string; why?: string; warn?: string; info?: { label: string; text: string }; action: string; voice?: boolean; show?: Act };
type Staged = { cards: readonly Option<string>[]; lines: (card: string) => readonly Line[] };

const MIC: Line = { glyph: "mic", text: "Allow the microphone.", action: "Allow" };
const HELLO: Line = { glyph: "wave", text: "Say hello.", action: "Done", voice: true };
const STEPS: readonly Staged[] = [
  {
    cards: MODELS,
    lines: (card) => {
      const answers: Line = { glyph: "spark", text: "Opal answers.", action: "Done" };
      if (card === "console") return [...KEYS.map((k): Line => ({ glyph: "key", text: k.text, action: "Check" })), answers];
      const words = WORDS[card as keyof typeof WORDS];
      return [{ glyph: "terminal", text: words.tool, action: "Done" }, { glyph: "person", text: words.signIn, action: "Sign in" }, answers];
    },
  },
  {
    cards: VOICES,
    lines: (card) => card === "local"
      ? [MIC, { glyph: "download", text: "Install the voice models.", action: "Install" }, HELLO, { glyph: "chat", text: "Opal says hello back.", action: "Done", voice: true }]
      : [{ glyph: "key", text: "Paste your OpenAI key.", action: "Check" }, MIC, HELLO],
  },
  {
    cards: [],
    lines: () => [{ ...LINKS.cloud, action: "Sign in", show: SHOWS.cloud }, { ...LINKS.chat, action: "Open", show: SHOWS.chat }, { ...LINKS.apps, action: "Open", show: SHOWS.apps }, { ...LINKS.card, action: "Open", show: SHOWS.card }],
  },
];

/** What the name step is handed when nothing was asked of the daemon. */
export const STAGED: SetupState = { step: 0, model: "claude", claude: { installed: true, signIn: null }, chatgpt: { installed: true, signedIn: false, plan: null }, ears: "local", openai: false, anthropic: false, cloud: false, workspace: null, name: null };

/** How long a bullet takes, and one with a voice in it. */
const WORK_MS = 700, VOICE_MS = 1700;

type Scene = { report: (share: number) => void; level: (v: number) => void; show: (what: Act) => void };

function Lines({ lines, report, level, show }: { lines: readonly Line[] } & Scene) {
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => report(done / lines.length), [done, lines.length, report]);
  useEffect(() => () => stop.current?.(), []);

  const press = (line: Line) => {
    setBusy(true);
    const began = performance.now();
    // A voice, as the scene's light sees one: words, with gaps between them.
    let frame = line.voice ? requestAnimationFrame(function speak(now) {
      frame = requestAnimationFrame(speak);
      const t = (now - began) / 1000;
      level(Math.max(0, Math.sin(t * 9) * 0.5 + Math.sin(t * 23) * 0.3 + 0.25));
    }) : 0;
    const timer = setTimeout(() => { stop.current?.(); setBusy(false); setDone((n) => n + 1); if (line.show) show(line.show); }, line.voice ? VOICE_MS : WORK_MS);
    stop.current = () => { clearTimeout(timer); cancelAnimationFrame(frame); level(0); stop.current = undefined; };
  };

  return (
    <ul className="onb-bullets">
      {lines.map((line, i) => (
        <Bullet key={line.text} glyph={line.glyph} state={i < done ? "done" : i === done ? "active" : "idle"} text={line.text} why={line.why} warn={line.warn} info={line.info}
          busy={busy && i === done} action={i === done ? line.action : null} onAction={() => press(line)} />
      ))}
    </ul>
  );
}

export function Rehearsal({ step, report, level, show }: { step: number } & Scene) {
  const staged = STEPS[step]!;
  const [card, setCard] = useState(staged.cards[0]?.id ?? "");
  return (
    <>
      {staged.cards.length > 0 && <Options value={card} options={staged.cards} onChange={setCard} />}
      <Lines key={card} lines={staged.lines(card)} report={report} level={level} show={show} />
    </>
  );
}
