import type { DecisionStatus } from "@egg/schema";
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { get, post } from "./api.ts";
import { EggProvider } from "./runtime.tsx";
import { Shot, shotOf } from "./Shot.tsx";
import { useStore } from "./state.ts";
import { useAppearance } from "./use-appearance.ts";
import { connect } from "./sync.ts";
import { Main } from "./views/Main.tsx";

/** Setup, with its scene, is fetched only when it is shown. */
const Onboarding = lazy(() => import("./onboarding/Onboarding.tsx"));

export type Status = { /** Setup is still under way (plan/48-onboarding.md). */ onboarding?: boolean; worldModel?: { endpoint: string; model: string } | null; decision: DecisionStatus; egg: string | null; workspaceId?: string; trouble?: string; staging?: boolean; agent: { name: string; ok: boolean; detail: string }; keys: { voice: boolean; judge: boolean; cloud: boolean; openai?: boolean; anthropic?: boolean; claudeToken?: boolean; chatgpt?: boolean }; models: Record<string, string | null>; thinker?: string | null; ears?: "live" | "local"; speakVoice?: string; speaks?: { model: string; voice: string } | null; cloudAgent?: "claude" | "codex" | null; cloudAccess?: "subscription" | "key"; budget?: boolean; limits?: { scope: string; until: string }[]; otherBrain?: boolean; heartbeat?: boolean; polish?: boolean; cloudSetup?: { status: "idle" | "running" | "done" | "failed"; step: string; detail: string }; cloudUpdate?: boolean; computer?: { on: boolean; version: string | null; failed: string | null; allowed: { accessibility: boolean; screen: boolean } | null } };

export function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [down, setDown] = useState(false);
  const ready = useStore((s) => s.ready);
  const theme = useStore((s) => s.definition.egg.theme);
  const { dark, tint } = useAppearance(theme.mode);
  // An egg that cannot be loaded yet is asked for again, like a daemon that is not there yet: never a blank page for good.
  const load = () => get<Status>("/api/status").then(async (s) => { if (s.egg) await connect(); setDown(false); setStatus(s); }).catch(() => setDown(true));
  useEffect(() => { void load(); }, []);
  // A staging copy says so in its tab, and nowhere else.
  useEffect(() => { document.title = status?.staging ? "Opal · staging" : "Opal"; }, [status?.staging]);
  useEffect(() => { if (!down) return; const t = setInterval(() => void load(), 1500); return () => clearInterval(t); }, [down]);
  // Setup shows until it is over, workspace or not. It is a night sky, so the page is dark under it.
  const [rehearse, setRehearse] = useState(() => new URLSearchParams(location.search).has("rehearse"));
  const setup = !!status && !status.trouble && (rehearse || !status.egg || status.onboarding === true);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.eggMode = dark || setup ? "dark" : "light";
    root.dataset.eggAccent = theme.accent;
    root.dataset.eggDensity = theme.density;
    root.dataset.eggType = theme.type;
    if (tint) {
      root.style.setProperty("--egg-sun-color", tint < 0 ? "#729ce6" : "#ffa16b");
      root.style.setProperty("--egg-sun-strength", String(Math.abs(tint)));
      root.dataset.sunlit = "";
    } else {
      root.style.removeProperty("--egg-sun-color");
      root.style.removeProperty("--egg-sun-strength");
      delete root.dataset.sunlit;
    }
  }, [dark, setup, theme, tint]);
  if (down) return <div className="app-blank"><span className="app-blank-dot" /></div>;
  if (!status) return <div className="app-blank" />;
  // An egg that is there and cannot be opened is said, with a way to ask again: never the first-launch setup over it.
  if (status.trouble) return <div className="app-blank"><div className="app-trouble"><span>{status.trouble}</span><button type="button" className="chip" onClick={() => void post<Status>("/api/wake").then(async (s) => { if (s.egg) await connect(); setStatus(s); }).catch(() => setDown(true))}>Try again</button></div></div>;
  // At `?rehearse` setup is gone through with nothing behind it, and the page it leaves is the one that was there.
  if (setup) return <Suspense fallback={<div className="app-blank" />}><Onboarding key={rehearse ? "rehearsal" : "setup"} rehearse={rehearse} status={status} onStatus={setStatus} onDone={(s) => { setRehearse(false); setStatus(s); if (!rehearse) void connect().catch(() => setDown(true)); }} /></Suspense>;
  if (!ready) return <div className="app-blank" />;
  // A picture of one page, for the polish pass: that page alone, nothing else started.
  const shot = shotOf();
  if (shot) return <Shot id={shot} dark={dark} />;
  return <EggProvider dark={dark}><Main key={status.workspaceId} status={status} dark={dark} solarTint={tint} onStatus={setStatus} /></EggProvider>;
}
