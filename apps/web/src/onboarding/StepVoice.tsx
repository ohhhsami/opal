// Step two of setup: how Opal hears and speaks (plan/48-onboarding.md). On this Mac, the models are fetched and
// the owner says hello to see them work. With GPT-Live, the key is checked by OpenAI and the microphone is heard.
// The scene's light follows the voice. The step can be skipped.
import type { EarsSession } from "@egg/voice";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { openEars } from "../stage/ears.ts";
import { type Mouth, openMouth } from "../stage/mouth.ts";
import { Bullet, type Option, Options } from "./Bullet.tsx";
import type { Checked, StepProps } from "./state.ts";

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

  const fetchEars = () => {
    const signal = stop.current!.signal;
    setInstall({ phase: "busy" });
    openEars({
      replying: () => false, shown: () => "",
      onEvent: (e) => {
        if (signal.aborted) return;
        if ((e.type === "draft" || e.type === "turn") && e.text.trim()) setHeard(e.text.trim());
        else if (e.type === "error" && e.fatal) setInstall({ phase: "failed", why: e.message });
      },
    }, status.models.hear ?? "", () => saying.current, (share) => setInstall((now) => (now.phase === "busy" ? { phase: "busy", share } : now)), signal).then(
      (session) => { if (signal.aborted) return void session.close(); ears.current = session; setInstall({ phase: "done" }); },
      (e: Error) => { if (!signal.aborted) setInstall({ phase: "failed", why: e.message }); },
    );
  };

  const speak = () => {
    if (!speaks) return;
    const signal = stop.current!.signal;
    setSpoke({ phase: "busy" });
    const said = () => { if (!signal.aborted) setSpoke({ phase: "done" }); };
    const failed = (why: string) => { if (!signal.aborted) setSpoke((now) => (now.phase === "done" ? now : { phase: "failed", why })); };
    if (mouth.current) { saying.current = HELLO; return mouth.current.say(HELLO, said); }
    openMouth(speaks.model, speaks.voice, () => undefined, (message) => { if (message) failed(message); }, signal).then(
      (m) => { if (signal.aborted) return m.close(); mouth.current = m; saying.current = HELLO; m.say(HELLO, said); },
      (e: Error) => failed(e.message),
    );
  };
  // Opal answers as soon as it has heard.
  const heardOnce = heard !== null;
  useEffect(() => { if (heardOnce && spoke.phase === "idle") speak(); }, [heardOnce]);

  const installed = install.phase === "done";
  const total = speaks ? 4 : 3;
  const count = (mic === "ok" ? 1 : 0) + (installed ? 1 : 0) + (heardOnce ? 1 : 0) + (speaks && spoke.phase === "done" ? 1 : 0);
  useEffect(() => report(count / total), [count, total, report]);

  return (
    <ul className="onb-bullets">
      <MicBullet mic={mic} allow={allow} />
      <Bullet glyph="download" state={mic !== "ok" ? "idle" : installed ? "done" : install.phase === "failed" ? "failed" : "active"} text="Install the voice models." busy={install.phase === "busy"}
        note={install.phase === "busy" && install.share !== undefined ? `${Math.round(install.share * 100)}%` : install.phase === "failed" ? install.why : null}
        action={mic !== "ok" || installed ? null : install.phase === "failed" ? "Try again" : "Install"} onAction={fetchEars} />
      <Bullet glyph="wave" state={!installed ? "idle" : heardOnce ? "done" : "active"} text="Say hello." note={heardOnce ? `“${heard!.slice(0, 40)}”` : installed ? "Listening" : null} />
      {speaks && <Bullet glyph="chat" state={!heardOnce ? "idle" : spoke.phase === "done" ? "done" : spoke.phase === "failed" ? "failed" : "active"} text="Opal says hello back." busy={spoke.phase === "busy"}
        note={spoke.phase === "failed" ? spoke.why : null} action={spoke.phase === "failed" ? "Try again" : null} onAction={speak} />}
    </ul>
  );
}

function Live({ state, refresh, report, level }: StepProps) {
  const { mic, allow } = useMic();
  const [key, setKey] = useState("");
  const [check, setCheck] = useState<Phase>({ phase: "idle" });
  const [heard, setHeard] = useState(false);
  const keyed = state.openai;
  const listen = keyed && mic === "ok" && !heard;

  const send = (e: FormEvent) => {
    e.preventDefault();
    setCheck({ phase: "busy" });
    void post<Checked>("/api/onboarding/openai", { key: key.trim() }).then((r) => r, (err: Error): Checked => ({ ok: false, reason: err.message })).then((r) => {
      setCheck(r.ok ? { phase: "done" } : { phase: "failed", why: r.reason });
      if (r.ok) { setKey(""); void refresh().catch(() => undefined); }
    });
  };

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

  const count = (keyed ? 1 : 0) + (mic === "ok" ? 1 : 0) + (heard ? 1 : 0);
  useEffect(() => report(count / 3), [count, report]);

  return (
    <ul className="onb-bullets">
      <Bullet glyph="key" state={keyed ? "done" : check.phase === "failed" ? "failed" : "active"} text="Paste your OpenAI key." note={keyed ? "Saved" : check.phase === "failed" ? check.why : null}>
        {!keyed && (
          <form className="onb-form" onSubmit={send}>
            <input className="well" type="password" autoComplete="off" spellCheck={false} placeholder="sk-" aria-label="OpenAI key" value={key} onChange={(e) => setKey(e.target.value)} />
            {check.phase === "busy" ? <span className="onb-busy" aria-label="Working" /> : <button type="submit" className="egg-button" data-tone="accent" disabled={!key.trim()}>Check</button>}
          </form>
        )}
      </Bullet>
      <MicBullet mic={mic} allow={allow} wait={!keyed} />
      <Bullet glyph="wave" state={heard ? "done" : listen ? "active" : "idle"} text="Say hello." note={heard ? "Heard" : listen ? "Listening" : null} />
    </ul>
  );
}

export function StepVoice(props: StepProps) {
  const { state, choose } = props;
  useEffect(() => {
    if (!defaulted && !state.openai && state.ears === "live") void choose({ ears: "local" }).catch(() => undefined);
    defaulted = true;
  }, []);
  return (
    <>
      <Options value={state.ears} options={VOICES} onChange={(id) => void choose({ ears: id }).catch(() => undefined)} />
      {state.ears === "local" ? <Local key="local" {...props} /> : <Live key="live" {...props} />}
    </>
  );
}
