import type { EggFile } from "@egg/schema";
import { useEffect, useState, useSyncExternalStore } from "react";
import { solarLight } from "./solar-light.ts";

const systemTheme = () => matchMedia("(prefers-color-scheme: dark)");
function watchSystem(change: () => void) {
  const media = systemTheme();
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}
const systemDark = () => systemTheme().matches;

export function useAppearance(mode: EggFile["theme"]["mode"]) {
  const system = useSyncExternalStore(watchSystem, systemDark);
  const [sun, setSun] = useState(() => solarLight(new Date(), null));
  useEffect(() => {
    if (mode !== "time") return;
    let place: GeolocationCoordinates | null = null;
    let active = true;
    const update = () => {
      if (active && !document.hidden) setSun(solarLight(new Date(), place));
    };
    update();
    const watch = navigator.geolocation?.watchPosition(
      ({ coords }) => { place = coords; update(); },
      (error) => { if (error.code === error.PERMISSION_DENIED) place = null; update(); },
      { maximumAge: 5 * 60_000, enableHighAccuracy: false },
    );
    const timer = window.setInterval(update, 15_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [mode]);
  return mode === "time" ? sun : { dark: mode === "auto" ? system : mode === "dark", tint: 0 };
}
