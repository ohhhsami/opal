import { AGENT_PROVIDER, type SetupTarget } from "@egg/schema";
import { post } from "../api.ts";
import { go, setState, toast } from "../state.ts";

export function openSetup(target: SetupTarget): void {
  if (target.kind === "retry-access") {
    void post("/api/setup/requests/refresh").catch(() => toast("Access check unavailable"));
    return;
  }
  if (target.kind === "helper-model") {
    const { hatchling, agent, access } = target;
    if (access === "key") return openSetup({ kind: "model-key", provider: AGENT_PROVIDER[agent] });
    setState({ cloudAuth: { hatchling, agent } });
    return go({ overlay: "hatchling", subject: hatchling });
  }
  go({ overlay: target.kind === "app" ? "apps" : "settings", setupTarget: target });
}
