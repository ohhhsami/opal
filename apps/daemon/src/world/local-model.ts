// The owner's Responses-compatible model server, used only for edits from a world.
import { createHash } from "node:crypto";
import { AcpDriver } from "../runs/acp.ts";
import { CODEX_COMMAND, codexEnv, codexNotes } from "../runs/codex.ts";

export type WorldModel = { endpoint: string; model: string };

export function readWorldModel(value: unknown): WorldModel | null {
  if (!value || typeof value !== "object") return null;
  const { endpoint, model } = value as Partial<WorldModel>;
  if (typeof endpoint !== "string" || typeof model !== "string" || !model.trim() || model.length > 200) return null;
  const url = URL.parse(endpoint);
  if (!url || !["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return { endpoint: url.href.replace(/\/+$/, ""), model: model.trim() };
}

export function worldBrain(talk: string | undefined, settings: WorldModel | null | undefined) {
  if (!talk || !/^m\.w-[a-z2-7]{16}$/.test(talk) || !settings) return null;
  const { endpoint, model } = settings;
  const driver = new AcpDriver(CODEX_COMMAND, "world-local", {
    notes: codexNotes,
    env: o => ({
      INITIAL_AGENT_MODE: codexEnv(o).INITIAL_AGENT_MODE!,
      MODEL_PROVIDER: "opal_local",
      CODEX_CONFIG: JSON.stringify({
        model, model_provider: "opal_local", web_search: "disabled", features: { apps: false },
        model_providers: { opal_local: { name: "World model", base_url: endpoint, wire_api: "responses", requires_openai_auth: false } },
      }),
    }),
  });
  const memory = createHash("sha256").update(JSON.stringify([endpoint, model])).digest("hex").slice(0, 20);
  return { driver, model, memory };
}
