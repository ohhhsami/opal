import { EggFile } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { solarLight } from "../src/solar-light.ts";

const equator = { latitude: 0, longitude: 0 };
const lightAt = (hour: string) => solarLight(new Date(`2026-03-21T${hour}:00Z`), equator);

describe("Time Mode", () => {
  it("gradually brightens blue dawn, then clears to daylight", () => {
    expect(lightAt("04:00")).toEqual({ dark: true, tint: 0 });
    const early = lightAt("05:45"), late = lightAt("06:00");
    expect(early.dark && late.dark).toBe(true);
    expect(late.tint).toBeLessThan(early.tint);
    expect(early.tint).toBeLessThan(0);
    expect(lightAt("06:10").dark).toBe(false);
    expect(lightAt("09:00")).toEqual({ dark: false, tint: 0 });
  });

  it("warms before sunset, then lets the glow fade through dusk", () => {
    const afternoon = lightAt("17:20"), sunset = lightAt("17:55");
    expect(afternoon.dark || sunset.dark).toBe(false);
    expect(afternoon.tint).toBeGreaterThan(0);
    expect(sunset.tint).toBeGreaterThan(afternoon.tint);
    expect(lightAt("18:15").dark).toBe(true);
    expect(lightAt("18:30").tint).toBeLessThan(lightAt("18:15").tint);
    expect(lightAt("19:00")).toEqual({ dark: true, tint: 0 });
  });

  it("uses longitude and handles polar day and polar night", () => {
    const noon = new Date("2026-06-21T12:00:00Z");
    expect(solarLight(noon, equator).dark).toBe(false);
    expect(solarLight(noon, { latitude: 0, longitude: 180 }).dark).toBe(true);
    for (const hours of [0, 6, 12, 18]) {
      noon.setUTCHours(hours);
      expect(solarLight(noon, { latitude: 80, longitude: 0 }).dark).toBe(false);
      expect(solarLight(noon, { latitude: -80, longitude: 0 }).dark).toBe(true);
    }
  });

  it("uses the device clock when location is unavailable", () => {
    const dawn = solarLight(new Date(2026, 5, 1, 5, 45), null);
    const sunset = solarLight(new Date(2026, 5, 1, 17, 45), null);
    expect(dawn.dark).toBe(true);
    expect(dawn.tint).toBeLessThan(0);
    expect(sunset.dark).toBe(false);
    expect(sunset.tint).toBeGreaterThan(0);
  });

  it("accepts a saved mode and defaults to Time Mode", () => {
    const workspace = { name: "Studio", format: 1 };
    expect(EggFile.parse({ ...workspace, theme: { mode: "time" } }).theme.mode).toBe("time");
    expect(EggFile.parse({ ...workspace, theme: { mode: "auto" } }).theme.mode).toBe("auto");
    expect(EggFile.parse(workspace).theme.mode).toBe("time");
  });
});
