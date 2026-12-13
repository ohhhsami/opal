import type { SetupTarget } from "@egg/schema";
import { go } from "../state.ts";

export function openSetup(target: SetupTarget) {
  go({ overlay: target.kind === "app" ? "apps" : "settings", setupTarget: target });
}
