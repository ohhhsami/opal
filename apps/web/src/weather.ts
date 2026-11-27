// The weather where the owner is, for the greeting at home. The place comes from the browser, rounded to about a
// kilometre before it leaves the machine, and goes only to Open-Meteo (free, no key). Kept for twenty minutes.
import { useEffect, useState } from "react";

export type Weather = { temp: number; icon: string; label: string; at: number };

const KEY = "egg.weather";
const FRESH_MS = 20 * 60_000;
const WINDY_KMH = 30;

/** WMO weather codes, as Open-Meteo gives them, to an icon and a word. Night has its own sky when clear. */
export function readSky(code: number, day: boolean, wind: number): { icon: string; label: string } {
  if (code >= 95) return { icon: "weather-storm", label: "Storm" };
  if (code >= 85 || (code >= 71 && code <= 77)) return { icon: "weather-snow", label: "Snow" };
  if (code >= 80) return { icon: "weather-showers", label: "Showers" };
  if (code >= 61) return { icon: "weather-rain", label: "Rain" };
  if (code >= 51) return { icon: "weather-drizzle", label: "Drizzle" };
  if (code >= 45) return { icon: "weather-fog", label: "Fog" };
  if (wind >= WINDY_KMH) return { icon: "weather-wind", label: "Windy" };
  if (code === 3) return { icon: "weather-cloud", label: "Cloudy" };
  if (code === 2) return { icon: day ? "weather-partly-day" : "weather-partly-night", label: "Partly cloudy" };
  return day ? { icon: "weather-sun", label: code === 1 ? "Mostly sunny" : "Sunny" } : { icon: "weather-moon", label: "Clear" };
}

function kept(): Weather | null {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? "null") as Weather | null;
    return w && Date.now() - w.at < FRESH_MS ? w : null;
  } catch { return null; }
}

function where(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 }),
      () => resolve(null),
      { timeout: 10_000, maximumAge: 6 * 60 * 60_000 },
    );
  });
}

/** Degrees as the owner's region reads them: Fahrenheit in the few places that use it. */
function fahrenheit(): boolean {
  const region = new Intl.Locale(navigator.language).maximize().region ?? "";
  return ["US", "LR", "MM", "BS", "BZ", "KY", "PW"].includes(region);
}

async function fetchWeather(): Promise<Weather | null> {
  const at = await where();
  if (!at) return null;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${at.lat}&longitude=${at.lon}&current=temperature_2m,weather_code,wind_speed_10m,is_day&timezone=auto${fahrenheit() ? "&temperature_unit=fahrenheit" : ""}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const { current: c } = (await res.json()) as { current: { temperature_2m: number; weather_code: number; wind_speed_10m: number; is_day: number } };
  const w = { temp: Math.round(c.temperature_2m), ...readSky(c.weather_code, c.is_day === 1, c.wind_speed_10m), at: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* not kept */ }
  return w;
}

/** The weather now, or null until it is known (or when the place is not given). */
export function useWeather(): Weather | null {
  const [w, setW] = useState<Weather | null>(kept);
  useEffect(() => {
    let live = true;
    const load = () => { if (!kept()) void fetchWeather().then((n) => { if (live && n) setW(n); }).catch(() => undefined); };
    load();
    const t = setInterval(load, FRESH_MS);
    return () => { live = false; clearInterval(t); };
  }, []);
  return w;
}
