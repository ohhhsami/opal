// Step two of setup: how Opal hears and speaks (plan/48-onboarding.md). On this Mac, the models are fetched and
// the owner says hello to see them work. With GPT-Live, the key is checked by OpenAI and the microphone is heard.
// The scene's light follows the voice. The step can be skipped.
import type { EarsSession } from "@egg/voice";
import { useEffect, useRef, useState } from "react";
import { openEars } from "../stage/ears.ts";
import { type Mouth, openMouth, STILL_LOADING, STILL_PREPARING } from "../stage/mouth.ts";
import { liveOpen } from "./abilities.ts";
import { KeyBullet } from "./KeyBullet.tsx";
import { Bullet, type Option, Options } from "./Bullet.tsx";
import type { StepProps } from "./state.ts";

export const VOICES: readonly Option<"local" | "live">[] = [
  { id: "local", label: "On this Mac", pro: "Private, nothing to pay", con: "A download first" },
  { id: "live", label: "GPT-Live", pro: "Most natural, talks live", con: "OpenAI key, paid by use" },
];
/** What Opal says back. */
const HELLO = "Hello.";
/** How loud counts as a voice, and for how long, when only the microphone is listened to. */
const LOUD = 0.06, LOUD_MS = 260;

/** Without a key for the hosted voice, the one on this Mac is the choice. Made once. */
let defaulted = false;
/** The owner picked a voice before this step: it stands. */
export const voiceChosen = () => { defaulted = true; };

type Mic = "ask" | "busy" | "ok" | "blocked";
function useMic(): { mic: Mic; allow: () => void } {
  const [mic, setMic] = useState<Mic>("ask");
  useEffect(() => { void navigator.permissions?.query({ name: "microphone" as PermissionName }).then((p) => { if (p.state === "granted") setMic("ok"); }, () => undefined); }, []);
  const allow = () => {
    setMic("busy");
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => { for (const t of stream.getTracks()) t.stop(); setMic("ok"); }, () => setMic("blocked"));
  };
  return { mic, allow };
}

const MicBullet = ({ mic, allow, wait }: { mic: Mic; allow: () => void; wait?: boolean }) => (
  <Bullet glyph="mic" state={mic === "ok" ? "done" : mic === "blocked" ? "failed" : wait ? "idle" : "active"} text="Allow the microphone." busy={mic === "busy"}
    note={mic === "blocked" ? "Blocked in the browser" : null} action={mic === "ok" || wait ? null : mic === "blocked" ? "Try again" : "Allow"} onAction={allow} />
);

type Phase = { phase: "idle" | "busy" | "done" | "failed"; why?: string };

function Local({ status, report, level }: StepProps) {
  const { mic, allow } = useMic();
  const [install, setInstall] = useState<Phase & { share?: number }>({ phase: "idle" });
  const [heard, setHeard] = useState<string | null>(null);
  const [spoke, setSpoke] = useState<Phase>({ phase: "idle" });
  const speaks = status.speaks ?? null;
  const ears = useRef<EarsSession | null>(null);
  const mouth = useRef<Mouth | null>(null);
  const stop = useRef<AbortController | null>(null);
  const saying = useRef("");

  useEffect(() => {
    const controller = stop.current = new AbortController();
    let frame = requestAnimationFrame(function loud() {
      frame = requestAnimationFrame(loud);
      if (ears.current || mouth.current) level(Math.max(ears.current?.micLevel() ?? 0, mouth.current?.level() ?? 0));
    });
    return () => { cancelAnimationFrame(frame); controller.abort(); void ears.current?.close(); mouth.current?.close(); ears.current = mouth.current = null; level(0); };
  }, [level]);

  /** What the speaking model last said went wrong, and what to tell while Opal says hello. */
  const mouthWhy = useRef<string | null>(null);
  const onMouthWarn = useRef<(why: string) => void>(() => undefined);
  const warned = (message: string | null) => {
    mouthWhy.current = message;
    if (message && message !== STILL_LOADING && message !== STILL_PREPARING) onMouthWarn.current(message);
  };

  // Both models load here, so Opal can answer the moment it hears hello.
  const fetchModels = () => {
    const signal = stop.current!.signal;
    setInstall({ phase: "busy" });
    void ears.current?.close();
    ears.current = null;
    const hearing = openEars({
      replying: () => false, shown: () => "",
      onEvent: (e) => {
        if (signal.aborted) return;
        if ((e.type === "draft" || e.type === "turn") && e.text.trim()) setHeard(e.text.trim());
        else if (e.type === "error" && e.fatal) setInstall({ phase: "failed", why: e.message });
      },
    }, status.models.hear ?? "", () => saying.current, (share) => setInstall((now) => (now.phase === "busy" ? { phase: "busy", share } : now)), signal).then(
      (session) => { if (signal.aborted) return void session.close(); ears.current = session; },
    );
    const speaking = !speaks || mouth.current ? Promise.resolve() : openMouth(speaks.model, speaks.voice, () => undefined, warned, signal).then(async (m) => {
      if (signal.aborted) return m.close();
      if (await m.ready()) return void (mouth.current = m);
      m.close();
      throw new Error(mouthWhy.current || "The speaking model did not load");
    });
    Promise.all([hearing, speaking]).then(
      () => { if (signal.aborted) return; setHeard(null); setInstall({ phase: "done" }); },
      (e: Error) => { if (signal.aborted) return; void ears.current?.close(); ears.current = null; setInstall({ phase: "failed", why: e.message }); },
    );
  };

  const speak = () => {
    if (!mouth.current) return;
    const signal = stop.current!.signal;
    setSpoke({ phase: "busy" });
    onMouthWarn.current = (why) => { if (!signal.aborted) setSpoke((now) => (now.phase === "done" ? now : { phase: "failed", why })); };
    saying.current = HELLO;
    mouth.current.say(HELLO, () => { if (!signal.aborted) setSpoke({ phase: "done" }); });
  };
  const installed = install.phase === "done";
  const heardOnce = installed && heard !== null;
  // Opal answers as soon as it has heard.
  useEffect(() => { if (heardOnce && spoke.phase === "idle") speak(); }, [heardOnce]);

  const total = speaks ? 4 : 3;
  const count = (mic === "ok" ? 1 : 0) + (installed ? 1 : 0) + (heardOnce ? 1 : 0) + (speaks && spoke.phase === "done" ? 1 : 0);
  useEffect(() => report(count / total), [count, total, report]);

  return (
    <ul className="onb-bullets">
      <MicBullet mic={mic} allow={allow} />
      <Bullet glyph="download" state={mic !== "ok" ? "idle" : installed ? "done" : install.phase === "failed" ? "failed" : "active"} text="Install the voice models." busy={install.phase === "busy"}
        note={install.phase === "busy" && install.share !== undefined ? `${Math.round(install.share * 100)}%` : install.phase === "failed" ? install.why : null}
        action={mic !== "ok" || installed ? null : install.phase === "failed" ? "Try again" : "Install"} onAction={fetchModels} />
      <Bullet glyph="wave" state={!installed ? "idle" : heardOnce ? "done" : "active"} text="Say hello." note={heardOnce ? `“${heard!.slice(0, 40)}”` : installed ? "Listening" : null} />
      {speaks && <Bullet glyph="chat" state={!heardOnce ? "idle" : spoke.phase === "done" ? "done" : spoke.phase === "failed" ? "failed" : "active"} text="Opal says hello back." busy={spoke.phase === "busy"}
        note={spoke.phase === "failed" ? spoke.why : null} action={spoke.phase === "failed" ? "Try again" : null} onAction={speak} />}
    </ul>
  );
}

function Live({ state, refresh, report, level }: StepProps) {
  const { mic, allow } = useMic();
  const [heard, setHeard] = useState(false);
  // A ChatGPT sign-in that opens live voice needs no key: the key's line is left out.
  const bySignIn = !state.openai && !!state.chatgpt.live;
  const keyed = state.openai || bySignIn;
  const listen = keyed && mic === "ok" && !heard;



  // Only the microphone is listened to here: a voice, loud enough, for long enough.
  useEffect(() => {
    if (!listen) return;
    let gone = false, frame = 0, stream: MediaStream | null = null, audio: AudioContext | null = null;
    void navigator.mediaDevices.getUserMedia({ audio: true }).then((got) => {
      if (gone) { for (const t of got.getTracks()) t.stop(); return; }
      stream = got;
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(got).connect(analyser);
      const wave = new Float32Array(analyser.fftSize);
      let loudFor = 0, last = performance.now();
      frame = requestAnimationFrame(function hear(now) {
        frame = requestAnimationFrame(hear);
        analyser.getFloatTimeDomainData(wave);
        let sum = 0;
        for (const v of wave) sum += v * v;
        const loud = Math.sqrt(sum / wave.length);
        level(Math.min(1, loud * 6));
        loudFor = loud > LOUD ? loudFor + (now - last) : Math.max(0, loudFor - (now - last) / 2);
        last = now;
        if (loudFor > LOUD_MS) setHeard(true);
      });
    }, () => undefined);
    return () => { gone = true; cancelAnimationFrame(frame); for (const t of stream?.getTracks() ?? []) t.stop(); void audio?.close(); level(0); };
  }, [listen, level]);

  const count = (keyed && !bySignIn ? 1 : 0) + (mic === "ok" ? 1 : 0) + (heard ? 1 : 0);
  useEffect(() => report(count / (bySignIn ? 2 : 3)), [count, bySignIn, report]);

  return (
    <ul className="onb-bullets">
      {!bySignIn && <KeyBullet maker="openai" keyed={keyed} refresh={refresh} text="Paste your OpenAI key." open />}
      <MicBullet mic={mic} allow={allow} wait={!keyed} />
      <Bullet glyph="wave" state={heard ? "done" : listen ? "active" : "idle"} text="Say hello." note={heard ? "Heard" : listen ? "Listening" : null} />
    </ul>
  );
}

export function StepVoice(props: StepProps) {
  const { state, choose } = props;
  useEffect(() => {
    if (!defaulted && !liveOpen(state) && state.ears === "live") void choose({ ears: "local" }).catch(() => undefined);
    defaulted = true;
  }, []);
  return (
    <>
      <Options value={state.ears} options={VOICES} onChange={(id) => void choose({ ears: id }).catch(() => undefined)} />
      {state.ears === "local" ? <Local key="local" {...props} /> : <Live key="live" {...props} />}
    </>
  );
}
