// Above the room at home: good morning by name, the time, the date and the weather, then what waits, if anything.
// Nothing else (E16). It rides up with the room when the scroll goes down to the tiles.
import { Icon } from "@egg/blocks";
import { useEffect, useState } from "react";
import { get } from "../api.ts";
import { go, setState, useStore } from "../state.ts";
import { useWeather } from "../weather.ts";
import "./greeting.css";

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

export function Greeting() {
  const now = useNow();
  const name = useOwnerName();
  const weather = useWeather();
  const toApprove = useStore((s) => s.proposals.filter((p) => p.status === "waiting").length + Object.values(s.approvals).flat().filter((a) => a.status === "waiting" && Date.parse(a.expiresAt) > Date.now()).length);
  const handedIn = useStore((s) => s.cards.length);
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const date = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return (
    <header className="greeting" aria-label="Today">
      <p className="greeting-line">
        <time className="egg-num" dateTime={now.toISOString()}>{time}</time>
        <span>{date}</span>
        {weather && <span className="greeting-sky" data-sky={weather.icon} title={weather.label}><Icon name={weather.icon} size={16} filled /><span className="egg-num">{weather.temp}°</span><span className="greeting-sky-word">{weather.label}</span></span>}
      </p>
      <h1 className="greeting-hello">{partOfDay(now.getHours())}{name && <>, <em>{name}</em></>}</h1>
      {(toApprove > 0 || handedIn > 0) && (
        <p className="greeting-waits">
          {toApprove > 0 && <button type="button" className="greeting-wait" data-tone="violet" onClick={() => setState({ bell: true })}><b className="egg-num">{toApprove}</b>to approve</button>}
          {handedIn > 0 && <button type="button" className="greeting-wait" data-tone="accent" onClick={() => go({ stage: "open" })}><b className="egg-num">{handedIn}</b>from hatchlings</button>}
        </p>
      )}
    </header>
  );
}
