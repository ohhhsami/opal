// The one computer driver this daemon keeps, the owner's switch for it, and what the app reports macOS allows.
import { loadSettings } from "../config.ts";
import type { Router } from "../http/router.ts";
import { CUA_DRIVER } from "../programs/catalog.ts";
import { programsHome, readState } from "../programs/store.ts";
import { checkProgram } from "../programs/update.ts";
import { type Allowed, Computer } from "./driver.ts";

/** Wanted: the owner turned it on, and a driver is made for this computer. */
export const computerWanted = (): boolean => loadSettings().computer === true && !!CUA_DRIVER.build(process.platform, process.arch);
export const computer = new Computer(computerWanted);

/** Only Opal uses this computer; helpers use their own in the cloud. */
export const usesComputer = (hatchling: string): boolean => hatchling === "h_first";

export type ComputerStatus = { on: boolean; version: string | null; failed: string | null; allowed: Allowed | null };
export function computerStatus(): ComputerStatus {
  const kept = readState(programsHome())["cua-driver"];
  return { on: computerWanted(), version: kept?.version ?? null, failed: kept?.failed ?? null, allowed: computer.allowed };
}

/** Turned on: fetched now, not at the next hourly look. Turned off: the driver stops. */
export function computerChanged(): void {
  if (computerWanted()) void checkProgram(CUA_DRIVER, { wants: () => true });
  else void computer.stop();
}

export function computerRoutes(r: Router): void {
  // Opal.app says what macOS allows it, on start, when its window comes back and after asking.
  r.post("/api/computer/allowed", async (c) => {
    const b = await c.body<Partial<Allowed>>();
    computer.setAllowed({ accessibility: b.accessibility === true, screen: b.screen === true });
    return computerStatus();
  });
}
