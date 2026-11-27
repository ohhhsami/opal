// Above the room at home: one line from the first hatchling, about the owner's day as it knows it (how the morning's
// workout went, the trip tomorrow), over a quiet line of time, date, weather and what waits. Nothing else (E16).
// Until the hatchling's line is ready, a plain hello by name holds its place. It rides up with the room when the
// scroll goes down to the tiles.
import { Icon } from "@egg/blocks";
import { type ReactNode, useEffect, useState } from "react";
import { get } from "../api.ts";
import { go, setState, useStore } from "../state.ts";
import { clock, degrees, useFormats } from "../formats.ts";
import { useWeather } from "../weather.ts";
import "./greeting.css";

/** How long the hatchling's line is asked for again while home stays open. The daemon keeps it between. */
const ASK_AGAIN_MS = 15 * 60_000;
/** How long the first ask waits for the weather, so the line can speak of it. */
const SKY_WAIT_MS = 2500;

export function partOfDay(hour: number): string {
  if (hour < 5 || hour >= 22) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // On the minute, so the clock never lags.
    let t = setTimeout(function tick() { setNow(new Date()); t = setTimeout(tick, 60_000 - (Date.now() % 60_000)); }, 60_000 - (Date.now() % 60_000));
    return () => clearTimeout(t);
  }, []);
  return now;
}

let named: Promise<string | null> | null = null;
function useOwnerName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    named ??= get<{ name: string | null }>("/api/you").then((r) => r.name).catch(() => null);
    void named.then(setName);
  }, []);
  return name;
}

/** The first hatchling's line, once it has one. Asked when the weather is known, or after a short wait without it. */
function useHatchlingLine(sky: string | null): string | null {
  const [line, setLine] = useState<string | null>(null);
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), SKY_WAIT_MS); return () => clearTimeout(t); }, []);
  const ready = waited || !!sky;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const ask = () => void get<{ text: string | null }>(`/api/greeting${sky ? `?sky=${encodeURIComponent(sky)}` : ""}`).then((r) => { if (live && r.text) setLine(r.text); }).catch(() => undefined);
    ask();
    const t = setInterval(ask, ASK_AGAIN_MS);
    return () => { live = false; clearInterval(t); };
  }, [ready, sky]);
  return line;
}

/** The owner's name, wherever the line says it, set apart. */
function withName(text: string, name: string | null): ReactNode {
  if (!name) return text;
  const at = text.indexOf(name);
  if (at < 0) return text;
  return <>{text.slice(0, at)}<em>{name}</em>{text.slice(at + name.length)}</>;
}

export function Greeting() {
  const now = useNow();
  const name = useOwnerName();
  const weather = useWeather();
  const formats = useFormats();
  const line = useHatchlingLine(weather ? `${weather.label}, ${degrees(weather.temp, formats.degrees)}` : null);
  const toApprove = useStore((s) => s.proposals.filter((p) => p.status === "waiting").length + Object.values(s.approvals).flat().filter((a) => a.status === "waiting" && Date.parse(a.expiresAt) > Date.now()).length);
  const handedIn = useStore((s) => s.cards.length);
  const time = clock(now, formats.clock);
  const date = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const hello = `${partOfDay(now.getHours())}${name ? `, ${name}` : ""}`;
  return (
    <header className="greeting" aria-label="Today">
      <h1 className="greeting-hello" key={line ?? "hello"}>{withName(line ?? hello, name)}</h1>
      <p className="greeting-line">
        <time dateTime={now.toISOString()}>{time}</time>
        <span>{date}</span>
        {weather && <span className="greeting-sky" data-tip={weather.label} aria-label={weather.label}><Icon name={weather.icon} size={15} /><span>{degrees(weather.temp, formats.degrees)}</span></span>}
        {toApprove > 0 && <button type="button" className="greeting-wait" onClick={() => setState({ bell: true })}>{toApprove} to approve</button>}
        {handedIn > 0 && <button type="button" className="greeting-wait" onClick={() => go({ stage: "open" })}>{handedIn} from {handedIn === 1 ? "hatchling" : "hatchlings"}</button>}
      </p>
    </header>
  );
}
