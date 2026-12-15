import { AGENT_PROVIDER, type CloudModel, type CloudState } from "@egg/schema";
import type { Services } from "../services.ts";
import { modelSetup } from "../runs/setup-queue.ts";
import type { Keys, Settings } from "../config.ts";

/** A saved key may be for voice. Only an actual payment choice overrides a subscription. */
export function cloudModel(settings: Settings, keys: Keys): CloudModel | undefined {
  const agent = settings.cloudAgent ?? settings.agent;
  if (agent !== "codex" && agent !== "claude") return;
  if (settings.cloudAgent && settings.cloudAccess) return { agent, access: settings.cloudAccess };
  if (settings.byKey && settings.agent === agent) return { agent, access: "key" };
  if ((settings.agent === agent && settings.byKey === false) || (agent === "codex" && !keys.openai))
    return { agent, access: "subscription" };
  // Older copies stored only a preferred provider. Keep the worker's existing order for those credentials.
}

export function missingModel(machine: CloudState["machine"], choice: CloudModel | undefined): boolean {
  const used = machine.thinksWith;
  if (!choice) return used?.by === "nothing";
  if (choice.access === "key") return used?.by !== "key" || used.agent !== choice.agent;
  if (machine.signedIn?.includes(choice.agent)) return false;
  return used?.agent !== choice.agent || !(used.by === "sign-in" || used.by === "token");
}

export function accessForPrompt(settings: Settings, keys: Keys): CloudModel {
  const agent = settings.cloudAgent ?? (settings.agent === "codex" ? "codex" : "claude");
  return cloudModel(settings, keys) ?? { agent, access: keys[AGENT_PROVIDER[agent]] && !(agent === "claude" && keys.claudeToken) ? "key" : "subscription" };
}

/** A missing state or a late reply from another account cannot resolve an alert. */
export function checkAccess(s: Services, id: string, machine: CloudState["machine"] | undefined, mark: string) {
  if (!machine || mark !== s.reach.mark) return;
  const choice = cloudModel(s.settings, s.keys);
  const need = missingModel(machine, choice) ? accessForPrompt(s.settings, s.keys) : null;
  if (machine.thinksWith || machine.signedIn !== undefined && choice?.access === "subscription") modelSetup(s, id, need);
  return need;
}
