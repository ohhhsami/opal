// The daemon's state: at most one open egg, and the setup that leads to it.
import type { DecisionInput } from "@egg/schema";
import { decisionKeys, decisionStatus } from "./judges/provider.ts";
import { cloudModel } from "./cloud/model-access.ts";
import { CloudBuild } from "./cloud/build.ts";
import { CloudSetup } from "./cloud/setup.ts";
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { eggDir, EGGS_HOME, eggExists, IN_USE, loadKeys, loadSettings, saveKeys, saveSettings, speaksOf, budgetOn } from "./config.ts";
import { Egg } from "./egg.ts";
import { codexSignIn } from "./runs/codex-sign-in.ts";
import { codexLive, canTryCodexLive } from "./runs/codex-live.ts";
import { chiefModel } from "./runs/models.ts";
import type { AgentDriver } from "./runs/driver.ts";
import { Services } from "./services.ts";
import { setReplyParser } from "./speak.ts";
import { computerStatus } from "./computer/here.ts";

import { Network } from "./publish/network.ts";

export class App {
  /** Account linking works before the first workspace exists. */
  readonly network = new Network({ get keys() { return loadKeys(); }, set keys(keys) { saveKeys(keys); } });
  services: Services | null = null;
  private driver?: AgentDriver;
  constructor(options: { driver?: AgentDriver } = {}) { this.driver = options.driver; }

  /** Opens the egg named in settings, or the only one there is. */
  async boot(): Promise<void> {
    try {
      const voice = (await import("@egg/voice/node")) as unknown as { parseTypedReply?: (text: string) => { parts: ({ type: "bubble"; text: string } | { type: "card"; card: { kind: string; content: Record<string, unknown> } })[] } };
      const parse = voice.parseTypedReply;
      if (parse) setReplyParser((text) => parse(text).parts.map((p) => (p.type === "bubble" ? { kind: "bubble" as const, text: p.text } : { kind: "card" as const, card: { kind: p.card.kind, content: p.card.content } })));
    } catch { /* the built-in reply splitting is used */ }
    const settings = loadSettings();
    const found = existsSync(EGGS_HOME) ? readdirSync(EGGS_HOME).filter((n) => eggExists(n)) : [];
    const name = settings.egg && eggExists(settings.egg) ? settings.egg : found[0];
    if (name) await this.open(await Egg.open(eggDir(name)));
  }

  /** Why the egg could not be opened, when it could not. The page says it; the daemon is up either way. */
  trouble: string | null = null;

  /** Opens the egg, and if that fails keeps why. Nothing an egg's folder holds keeps the daemon from starting. */
  async wake(): Promise<void> {
    try { await this.boot(); this.trouble = null; }
    catch (e) {
      this.trouble = ((e as Error).message ?? String(e)).split("\n")[0]!.slice(0, 240);
      console.error("Opal could not open the workspace", e);
    }
  }

  private async open(egg: Egg): Promise<void> {
    await this.services?.stop();
    this.services = new Services(egg, { driver: this.driver });
    this.services.start();
  }

  readonly cloudSetup = new CloudSetup();
  readonly cloudBuild = new CloudBuild();

  async status(): Promise<Record<string, unknown>> {
    const keys = loadKeys();
    const settings = loadSettings();
    const decision = decisionStatus(keys);
    const model = cloudModel(settings, keys);
    const driver = this.services?.driver ?? this.driver ?? Services.driverFor(settings);
    const chatgpt = (await codexSignIn()) === "chatgpt";
    // Whether the ChatGPT sign-in opens live voice is asked in the background, and told once known.
    if (this.services) this.services.livePreparation.sync(this.services, chatgpt);
    else if (chatgpt && !keys.openai) void codexLive();
    return {
      egg: this.services?.egg.name ?? null,
      workspaceId: this.services?.egg.id,
      ...(this.trouble && !this.services ? { trouble: this.trouble } : {}),
      staging: !IN_USE,
      // Setup is still under way: the page stays in it, workspace or not.
      onboarding: !!settings.onboarding,
      agent: { name: driver.name, ...(await driver.available()) },
      decision,
      keys: { voice: !!keys.openai || (chatgpt && canTryCodexLive()), judge: decision.saved[decision.provider], cloud: !!(keys.cloudUrl && keys.cloudToken), openai: !!keys.openai, anthropic: !!keys.anthropic, claudeToken: !!keys.claudeToken, chatgpt },
      // What cloud hatchlings think with, and how setting the cloud up is going.
      // What a cloud hatchling will think with: the owner's choice, else a subscription before a key.
      cloudAgent: model?.agent ?? settings.cloudAgent ?? (keys.claudeToken || keys.anthropic ? "claude" : keys.openai ? "codex" : null),
      cloudAccess: model?.access,
      cloudSetup: this.cloudSetup.state,
      // True once the worker has said it is another build than the one this copy carries.
      cloudUpdate: this.cloudBuild.update === true,
      worldModel: settings.worldModel ?? null,
      models: settings.models,
      // The fixed model, or the one used most recently when Opal follows the work.
      thinker: chiefModel(driver.name, null, settings.models.thinker) ?? this.services?.spend.thinker() ?? null,
      ears: settings.ears ?? "live",
      speaks: speaksOf(settings), speakVoice: settings.speakVoice,
      budget: budgetOn(settings),
      heartbeat: settings.heartbeat !== false,
      polish: settings.polish !== false,
      // Opal using this computer's apps: the switch, the driver's version, and what macOS allows Opal.app.
      computer: computerStatus(),
      // Model limits that hold now, and whether one may send work to another vendor's brain.
      limits: this.services?.limits.list() ?? [],
      otherBrain: settings.otherBrain !== false,
    };
  }

  /** First launch: connect an agent, add keys, name the egg. Then the room opens with one egg in it. */
  async setup(input: { decision?: DecisionInput; name?: string; openai?: string; judge?: string; cloudUrl?: string; cloudToken?: string; agent?: "claude" | "acp" | "fake" }): Promise<Record<string, unknown>> {
    const keys = Object.fromEntries(Object.entries({ openai: input.openai, judge: input.judge, cloudUrl: input.cloudUrl, cloudToken: input.cloudToken }).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, v!.trim()]));
    if (input.decision) Object.assign(keys, decisionKeys(input.decision, loadKeys()));
    if (Object.keys(keys).length) saveKeys(keys);
    if (input.agent) saveSettings({ agent: input.agent });
    if (input.name?.trim() && !this.services) {
      const name = input.name.trim().slice(0, 40);
      const dir = eggDir(name);
      const egg = existsSync(join(dir, "definition", "egg.json")) ? await Egg.open(dir) : await Egg.create(dir, name);
      saveSettings({ egg: basename(dir) });
      await this.open(egg);
      await this.services!.growth.reviewAll("created");
    }
    this.services?.reconfigure();
    return this.status();
  }

  async close(): Promise<void> { await this.services?.stop(); await this.services?.egg.close(); }
}
