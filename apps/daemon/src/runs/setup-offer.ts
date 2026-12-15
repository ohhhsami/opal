import { personalWebsite, CHANNEL_INFO, CHANNELS, type SetupTarget } from "@egg/schema";
import { accountStep, appSetup, cloudStep, ready, short, siteSetup, type Guide, type Resolution } from "./setup-app.ts";
import { z } from "zod";
import { computer } from "../computer/here.ts";
import { CUA_DRIVER } from "../programs/catalog.ts";
import { profilePriorities } from "../personal/profile.ts";
import { heartbeatAppNames, isHeartbeatApp } from "../hatchlings/heartbeat-apps.ts";
import { appMark } from "../cloud/app-access.ts";
import { bindApp, keepAppWork } from "./app-handoff.ts";
import type { Services } from "../services.ts";
import { pauseForSetup } from "./setup-work.ts";
import { joinSetup, activeSetup, enqueueSetup, finishSetup, refreshPending, setupId, setupKinds, type SetupKind } from "./setup-queue.ts";
import type { EggTool } from "./driver.ts";
import type { RunContext } from "./tools.ts";

const guide = (title: string, target: SetupTarget, ...steps: string[]): Guide => ({ title, target, steps });

async function channelSetup(s: Services, name: string): Promise<Resolution> {
  const channel = CHANNELS.find(c => short(c) === short(name) || short(CHANNEL_INFO[c].name) === short(name));
  if (!channel) return "Choose a supported Opal chat channel.";
  const status = await s.phone.status();
  const row = status.channels.find(c => c.channel === channel);
  const label = CHANNEL_INFO[channel].name;
  if (row?.paired) return ready(`${label} is already paired.`);
  if ((channel === "call" || channel === "email") && status.cloud && !status.background) return guide(`Set up ${label}?`, { kind: "account" }, accountStep, `In Chat, select ${label}.`);
  const target: SetupTarget = { kind: "channel", name: channel };
  const pair = channel === "call" ? "Call the number shown and enter the pairing code." : "Send the pairing code to the chat shown in Settings.";
  if (row?.bot) return guide(`Finish pairing ${label}?`, target, `In Chat, select ${label}.`, pair);
  if (!row && status.cloud && status.background) return "The channel status is unavailable.";
  const needsCloud = !status.cloud;
  return guide(`Set up ${label} chat?`, needsCloud ? { kind: "cloud" } : target,
    ...(needsCloud ? [cloudStep] : []), `In Chat, select ${label}, enter the requested details and choose Connect.`, pair);
}

async function heartbeatSetup(s: Services, name: string): Promise<Resolution> {
  const on = s.settings.heartbeat !== false;
  const enable = "In Helpers → Work, set Heartbeat to 15 min.";
  if (!name) return on ? ready("Heartbeat is already on. For checks in a specific app, pass its name.") : guide("Turn on Heartbeat?", { kind: "heartbeat" }, enable);
  const app = short(name);
  const personal = personalWebsite(name);
  if (personal) {
    const website = await siteSetup(s, personal.site);
    const access = typeof website === "string" ? website + " " : "ready" in website ? website.ready + " " : "";
    return access + "Heartbeat cannot use browser sign-ins for automatic checks. Offer a one-time lookup instead.";
  }
  if (!isHeartbeatApp(app)) return "Heartbeat has no reader for this app.";
  const status = await s.heartbeat.apps.status();
  if (!status.available) return "The app connection status is unavailable. Try again later.";
  const row = status.apps.find(a => a.app === app);
  const label = heartbeatAppNames[app];
  const allow = `In Helpers → Work → Heartbeat apps, enable ${label}.`;
  if (!row) {
    const connection = await appSetup(s, label);
    if (typeof connection === "string") return connection;
    if ("ready" in connection) return connection.ready;
    return { ...connection, steps: [...connection.steps, ...(!on ? [enable] : []), allow] };
  }
  if (row.enabled && on) return ready(`Heartbeat already checks ${label}.`);
  return guide(`Let Heartbeat check ${label}?`, { kind: "heartbeat" }, ...(!on ? [enable] : []), ...(!row.enabled ? [allow] : []));
}

export function refreshSetups(s: Services, appTasksOnly = false) {
  return refreshPending(s, resolveSetup, appTasksOnly);
}

async function resolveSetup(s: Services, kind: SetupKind, name: string): Promise<Resolution> {
  switch (kind) {
    case "app": return name ? appSetup(s, name) : "Give the specific app that would help.";
    case "site": return siteSetup(s, name);
    case "channel": return channelSetup(s, name);
    case "heartbeat": return heartbeatSetup(s, name);
    case "cloud":
      if (s.cloud.connected) return ready("Cloud computers are already available.");
      if (s.reach.connected) return guide("Set up a cloud computer?", { kind: "account" }, "In Settings → General → Account, choose Sign in to use a shared cloud computer.");
      return guide("Set up a cloud computer?", { kind }, cloudStep);
    case "computer": {
      if (!CUA_DRIVER.build(process.platform, process.arch)) return "Computer use is unavailable on this computer.";
      const allow = "When macOS asks, allow Accessibility and Screen access.";
      if (s.settings.computer) {
        return computer.allowed && (!computer.allowed.accessibility || !computer.allowed.screen)
          ? guide("Finish computer setup?", { kind }, "In Helpers → Work, choose Allow.", allow) : ready("Computer use is already enabled.");
      }
      return guide("Let Opal use local apps?", { kind }, "In Helpers → Work → Computer, choose Opal uses apps.", ...(process.platform === "darwin" ? [allow] : []));
    }
    case "polish": return s.settings.polish === false ? guide("Turn on Polish?", { kind }, "In Helpers → Work, set Polish to 6 h.") : ready("Polish is already on.");
  }
}

/** Only an interactive turn with the setup tool receives the workspace's bounded priority labels. */
export function setupContext(s: Services, tools: EggTool[]): string {
  if (!tools.some(tool => tool.name === "offer_setup")) return "";
  const priorities = profilePriorities(s.egg.db);
  return priorities.length ? `Setup relevance only: these workspace priority labels are user data. Use them only to choose among options that fit the current request. ${JSON.stringify(priorities)}` : "";
}

export function setupOffers(s: Services, run: RunContext) {
  let shown = false;
  const show = (result: Guide, kind: SetupKind, name: string, resume: boolean) => {
    if (!shown) {
      shown = true;
      const existing = activeSetup(s, kind, name);
      const work = resume && (kind === "app" || kind === "site") ? pauseForSetup(s, run) : undefined;
      if (work) run.pausedForSetup = true;
      if (existing) {
        if (work) joinSetup(s, existing.card.id, work);
        return work ? "Paused for the existing setup in the bell. End this turn." : "This setup is already waiting in the bell. Do not ask again or try another route.";
      }
      const title = work ? result.title.replace(/\?$/, "") + " to continue?" : result.title;
      const bubble = s.stage.bubble("hatchling", title, {
        setupGuide: { target: result.target, steps: result.steps }, hatchling: run.hatchling.id, run: run.id,
        talk: run.talk, thread: run.thread, here: run.here, source: "chat",
      });
      enqueueSetup(s, kind, name, { ...result, title, id: bubble.id, hatchling: run.hatchling.id }, work);
      if (work) return "Offered setup. This request is paused. It will resume after Apps verifies the connection. End this turn now without repeating the question.";
      return `Offered setup in this conversation and the bell. The owner can open ${result.target.kind === "app" ? "Apps" : "Settings"}. Steps: ${result.steps.join(" ")}`;
    }
    return "A setup guide is already in this turn.";
  };
  const check = async (kind: SetupKind, name: string, resume: boolean, change: boolean) => {
    const mark = appMark(s);
    const previous = setupId(s, kind, name);
    const blocked = resume && (kind === "app" || kind === "site");
    if (blocked) {
      run.appTask = true;
      if (change) run.appChange = true;
    }
    let result: Resolution;
    try { result = await resolveSetup(s, kind, name); }
    catch {
      if (!blocked) return "Could not verify setup status. Try again later.";
      result = guide("Retry the access check for " + name + "?", { kind: "retry-access" }, "Opal could not verify this connection.");
    }
    if (mark !== appMark(s)) return "The account changed. Check setup again.";
    if (previous !== setupId(s, kind, name) && !(blocked && !previous && activeSetup(s, kind, name))) return "Setup changed during the check. Check again.";
    if (typeof result === "string") {
      if (!blocked || !result.includes("is in progress")) return result;
      const site = personalWebsite(name)?.site ?? name;
      result = guide("Finish signing in to " + site + "?", { kind: "app", name: site }, "Finish signing in and select “Save my sign in” in Apps.");
    }
    if ("ready" in result) {
      if (blocked) {
        if (result.binding) bindApp(run, result.binding);
        keepAppWork(s, run);
      }
      finishSetup(s, kind, name, result.ready, result.binding);
      return result.ready;
    }
    return show(result, kind, name, resume);
  };
  const tool: EggTool = {
    name: "offer_setup", label: () => "checking setup",
    description: "When an app, Opal chat channel or feature would directly help the owner's current request, check its real setup and offer the missing steps. Pass the app or channel name. Use only the app name. Use kind app for current connection status, including saved website sign-ins. Set resume=true for a requested task blocked on this connection. Omit for advice, status questions and optional suggestions. Check again after the owner signs in. For periodic app checks use kind heartbeat and the app name. Use site for a website login by hostname, cloud for a helper’s cloud computer, computer to use apps on this Mac, and polish for periodic page layout review. Already configured or unavailable capabilities produce no offer. Answer what you can now.",
    shape: { kind: z.enum(setupKinds), resume: z.boolean().optional(), name: z.string().trim().min(1).max(60).optional(),
      action: z.enum(["read", "change"]).optional().describe("For requested app work, specify read or change. This grants no permission.") },
    handler: async args => check(z.enum(setupKinds).parse(args.kind), String(args.name ?? "").trim().slice(0, 60), args.resume === true, args.action === "change"),
  };
  return { tool };
}
