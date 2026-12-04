import type { DecisionStatus } from "@egg/schema";
import { useEffect, useState } from "react";
import { get, post } from "./api.ts";
import { EggProvider } from "./runtime.tsx";
import { Shot, shotOf } from "./Shot.tsx";
import { useStore } from "./state.ts";
import { connect } from "./sync.ts";
import { Main } from "./views/Main.tsx";
import { Setup } from "./views/Setup.tsx";

export type Status = { decision: DecisionStatus; egg: string | null; trouble?: string; staging?: boolean; agent: { name: string; ok: boolean; detail: string }; keys: { voice: boolean; judge: boolean; cloud: boolean; openai?: boolean; anthropic?: boolean; claudeToken?: boolean; chatgpt?: boolean }; models: Record<string, string | null>; thinker?: string | null; ears?: "live" | "local"; speaks?: { model: string; voice: string } | null; cloudAgent?: "claude" | "codex" | null; budget?: boolean; limits?: { scope: string; until: string }[]; otherBrain?: boolean; heartbeat?: boolean; polish?: boolean; cloudSetup?: { status: "idle" | "running" | "done" | "failed"; step: string; detail: string }; cloudUpdate?: boolean };

function useDark(mode: "light" | "dark" | "auto"): boolean {
  const [system, setSystem] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSystem(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return mode === "auto" ? system : mode === "dark";
}

export function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [down, setDown] = useState(false);
  const ready = useStore((s) => s.ready);
  const theme = useStore((s) => s.definition.egg.theme);
  const dark = useDark(theme.mode);
  // An egg that cannot be loaded yet is asked for again, like a daemon that is not there yet: never a blank page for good.
  const load = () => get<Status>("/api/status").then(async (s) => { if (s.egg) await connect(); setDown(false); setStatus(s); }).catch(() => setDown(true));
  useEffect(() => { void load(); }, []);
  // A staging copy says so in its tab, and nowhere else.
  useEffect(() => { document.title = status?.staging ? "Opal · staging" : "Opal"; }, [status?.staging]);
  useEffect(() => { if (!down) return; const t = setInterval(() => void load(), 1500); return () => clearInterval(t); }, [down]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.eggMode = dark ? "dark" : "light";
    root.dataset.eggAccent = theme.accent;
    root.dataset.eggDensity = theme.density;
    root.dataset.eggType = theme.type;
  }, [dark, theme]);
  if (down) return <div className="app-blank"><span className="app-blank-dot" /></div>;
  if (!status) return <div className="app-blank" />;
  // An egg that is there and cannot be opened is said, with a way to ask again: never the first-launch setup over it.
  if (status.trouble) return <div className="app-blank"><div className="app-trouble"><span>{status.trouble}</span><button type="button" className="chip" onClick={() => void post<Status>("/api/wake").then(async (s) => { if (s.egg) await connect(); setStatus(s); }).catch(() => setDown(true))}>Try again</button></div></div>;
  if (!status.egg) return <Setup status={status} onDone={(s) => { setStatus(s); void connect().catch(() => setDown(true)); }} />;
  if (!ready) return <div className="app-blank" />;
  // A picture of one page, for the polish pass: that page alone, nothing else started.
  const shot = shotOf();
  if (shot) return <Shot id={shot} dark={dark} />;
  return <EggProvider dark={dark}><Main status={status} dark={dark} onStatus={setStatus} /></EggProvider>;
}
