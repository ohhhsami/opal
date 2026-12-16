// Every HTTP and HTTPS request a machine makes arrives here, outside the machine. Nothing else leaves it.
// This is where the allow list, the vault and the machine's own small API are enforced.
import { relay } from "../relay.ts";
import { WorkerEntrypoint } from "cloudflare:workers";
import { otherCards, otherCardsError, SESSION_MAX, type Scope } from "@egg/schema";
import type { HatchlingAgent } from "../agent.ts";
import { fail, json, readJson } from "../http.ts";
import { directModelPath, modelProxy } from "./model.ts";
import { hubOf } from "../whose.ts";
import { INTERNAL_HOST, SIGN_IN_HOSTS, injectVault, isPageVisit, mayReach, parseHosts, vaultNamesIn } from "./policy.ts";

type Agent = DurableObjectStub<HatchlingAgent>;
type Props = { hatchling: string };

/** A hatchling's internet scope changes rarely. It is not secret, so a short cache saves a call per request. */
const scopes = new Map<string, { internet: Scope["internet"]; until: number }>();

export class Outbound extends WorkerEntrypoint<Env, Props> {
  override async fetch(request: Request): Promise<Response> {
    const id = this.ctx.props.hatchling;
    const agent = this.env.HATCHLING.getByName(id);
    const url = new URL(request.url);
    if (url.hostname === INTERNAL_HOST) return this.#inside(request, url, id, agent);
    // A model call made straight to the provider is counted like one made through the worker's own address.
    const direct = directModelPath(url);
    if (direct) return modelProxy(request, direct, url.search, agent, this.env, id);

    const internet = await this.#scope(id, agent);
    if (internet === null) return new Response("Opal: this machine has no helper", { status: 403 });
    if (!mayReach(url.hostname, internet, [...parseHosts(this.env.EGG_BASE_HOSTS), ...SIGN_IN_HOSTS]).allow) {
      this.ctx.waitUntil(agent.seen("error", `Blocked: ${url.hostname} is not on the allow list`));
      return new Response(`Opal: ${url.hostname} is not on this helper's allow list`, { status: 403 });
    }
    let headers = request.headers;
    const names = vaultNamesIn(request.headers);
    if (names.length) {
      const swapped = injectVault(request.headers, url.hostname, await hubOf(this.env, id).secretsFor(url.hostname, names));
      if (swapped.refused.length) return new Response(`Opal: vault ${swapped.refused.join(", ")} is not bound to ${url.hostname}`, { status: 403 });
      headers = swapped.headers;
      this.ctx.waitUntil(agent.seen("visit", `Used vault ${swapped.used.join(", ")} at ${url.hostname}`));
    } else if (isPageVisit(request)) {
      this.ctx.waitUntil(agent.seen("visit", `${url.origin}${url.pathname}`));
    }
    // Redirects go back to the machine, so each hop is checked and a secret never follows one.
    return fetch(new Request(request, { headers, redirect: "manual" }));
  }

  async #scope(id: string, agent: Agent): Promise<Scope["internet"] | null> {
    const cached = scopes.get(id);
    if (cached && cached.until > Date.now()) return cached.internet;
    const reach = await agent.reach();
    if (!reach) return null;
    scopes.set(id, { internet: reach.internet, until: Date.now() + 15_000 });
    return reach.internet;
  }

  /** http://egg.internal/h/<id>/... The machine can only ever speak for its own hatchling. */
  async #inside(request: Request, url: URL, id: string, agent: Agent): Promise<Response> {
    const match = /^\/h\/([^/]+)\/(model|propose|approval|memory|supervise|say|message|call|app|pay|login|mcp)(\/.*)?$/.exec(url.pathname);
    if (!match || match[1] !== id) return fail(404, "unknown path");
    const [, , what, rest = ""] = match;
    if (what === "model") return modelProxy(request, rest, url.search, agent, this.env, id);
    // The owner's apps and sites as MCP tools: the same calls as egg-app and egg-login (plan/58-connections.md).
    if (what === "mcp") {
      return relay(request, {
        app: (body) => agent.app(body),
        login: (body) => agent.login(body),
        status: (id) => agent.approvalStatus(id),
      });
    }
    if (what === "approval" && request.method === "GET") {
      const card = await agent.approvalStatus(rest.slice(1));
      return card ? json(card) : fail(404, "unknown approval");
    }
    if (request.method !== "POST") return fail(405, "POST only");
    if (what === "login" && rest === "/verified") {
      const ticket = request.headers.get("X-Opal-Check");
      if (!ticket || !await agent.verifiedLogin(ticket, await readJson(request, SESSION_MAX))) return fail(403, "No matching check");
      return new Response(null, { status: 204 });
    }
    const body = ((await readJson(request, 4 * 1024 * 1024)) ?? {}) as Record<string, unknown>;
    const text = (key: string): string => (typeof body[key] === "string" ? (body[key] as string) : "");
    // What reaches the owner or the helper's memory names no card but the wallet's (plan/44-wallet.md).
    if (what === "propose" || what === "approval" || what === "memory") {
      const { cards } = await hubOf(this.env, id).wallet();
      const others = otherCards(JSON.stringify(body), cards);
      if (others.length) return fail(400, otherCardsError(others, cards));
    }
    switch (what) {
      case "propose": {
        const result = await agent.propose(body);
        return json(result, result.ok ? 200 : 400);
      }
      case "approval": {
        const card = await agent.askApproval(text("action"), text("detail"));
        return json(card, "error" in card ? 400 : 200);
      }
      case "memory":
        return json(await agent.remember(text("text")));
      case "message": {
        const result = await agent.message(text("to"), text("text"));
        return json(result, result.ok ? 200 : 400);
      }
      case "call": {
        const result = await agent.ring(text("text"));
        return json(result, result.ok ? 200 : 400);
      }
      case "app": {
        const result = await agent.app(body);
        return json(result, "error" in result ? 400 : 200);
      }
      case "pay": {
        const result = await agent.pay(body);
        return json(result, "error" in result ? 400 : 200);
      }
      case "login": {
        const result = await agent.login(body);
        return json(result, "error" in result ? 400 : 200);
      }
      case "say": {
        const result = await agent.say(text("text"));
        return json(result, result.ok ? 200 : 400);
      }
      default: {
        const result = await agent.supervise(text("op"), text("name"), text("command"));
        return json(result, result.ok ? 200 : 400);
      }
    }
  }
}
