import { useEffect, useState } from "react";
import { get } from "./api.ts";
import { EggProvider } from "./runtime.tsx";
import { useStore } from "./state.ts";
import { connect } from "./sync.ts";
import { Main } from "./views/Main.tsx";
import { Setup } from "./views/Setup.tsx";

export type Status = { egg: string | null; staging?: boolean; agent: { name: string; ok: boolean; detail: string }; keys: { voice: boolean; judge: boolean; cloud: boolean; openai?: boolean; anthropic?: boolean; claudeToken?: boolean }; models: Record<string, string | null>; thinker?: string | null; ears?: "live" | "local"; speaks?: { model: string; voice: string } | null; cloudAgent?: "claude" | "codex" | null; budget?: boolean; heartbeat?: boolean; cloudSetup?: { status: "idle" | "running" | "done" | "failed"; step: string; detail: string }; cloudUpdate?: boolean };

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
  const load = () => get<Status>("/api/status").then((s) => { setDown(false); setStatus(s); if (s.egg) void connect(); }).catch(() => setDown(true));
  useEffect(() => { void load(); }, []);
  // A staging copy says so in its tab, and nowhere else.
  useEffect(() => { document.title = status?.staging ? "Egg · staging" : "Egg"; }, [status?.staging]);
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
  if (!status.egg) return <Setup status={status} onDone={(s) => { setStatus(s); void connect(); }} />;
  if (!ready) return <div className="app-blank" />;
  return <EggProvider dark={dark}><Main status={status} dark={dark} onStatus={setStatus} /></EggProvider>;
}
