// Approximate solar elevation from NOAA's General Solar Position Calculations.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
const RAD = Math.PI / 180;
const HORIZON = -0.833; // The upper edge of the sun appears at this geometric elevation.
type Place = { latitude: number; longitude: number };

function smooth(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function position(now: Date, place: Place | null) {
  if (!place) {
    // With no location, approximate sunrise and sunset at 6 am and 6 pm on the device.
    const localHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const angle = (localHour - 12) * 15 * RAD;
    return { elevation: Math.asin(Math.cos(angle)) / RAD, angle };
  }
  const year = now.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const fraction = (now.getTime() - start - 12 * 3_600_000) / (Date.UTC(year + 1, 0, 1) - start);
  const g = 2 * Math.PI * fraction;
  const { sin, cos } = Math;
  const equation = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g)
    - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g));
  const declination = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g)
    - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g)
    - 0.002697 * cos(3 * g) + 0.00148 * sin(3 * g);
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
  const angle = ((minutes + equation) / 4 + place.longitude - 180) * RAD;
  const lat = place.latitude * RAD;
  const height = sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(angle);
  return { elevation: Math.asin(Math.max(-1, Math.min(1, height))) / RAD, angle };
}

/** Negative tint is blue dawn, positive is warm sunset. Zero leaves the studio in its usual light. */
export function solarLight(now: Date, place: Place | null) {
  const { elevation, angle } = position(now, place);
  // Blend near solar noon and midnight too, for places where the sun skims the horizon.
  const evening = smooth(-0.25, 0.25, Math.sin(angle));
  const dawn = smooth(-12, HORIZON, elevation) * (1 - smooth(HORIZON, 6, elevation));
  const sunset = smooth(-8, HORIZON, elevation) * (1 - smooth(HORIZON, 16, elevation));
  return { dark: elevation < HORIZON, tint: evening * sunset - (1 - evening) * dawn };
}
