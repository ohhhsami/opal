// The cloud worker. It checks the daemon's token and routes each request in CLOUD_ROUTES to the object that owns it.
import { getAgentByName } from "agents";
import { checkBearer, sameSecret } from "./auth.ts";
import { copyCallback, copyHub, copyAsked, copyMay, copyOf, copyPath, place } from "./copy.ts";
import { copyAddress, mailCopy, sharedDomain } from "./shared-domain.ts";
import { keysAnswer } from "./build.ts";
import { readMail } from "./channels/email.ts";
import { fail, json, readJson, readText } from "./http.ts";
import { publicEntry } from "./network/origins.ts";
import { network } from "./network/router.ts";
import { own } from "./own/router.ts";
import { sourceAsked, sourceOpen } from "./sources/router.ts";
import { walletAsked } from "./wallet/router.ts";
import { loginsAsked } from "./logins/router.ts";
import { connectionsAsked, connectOpen } from "./connections/router.ts";
import { figures } from "./figures/router.ts";
import { linkDoor, through } from "./links/door.ts";
import { world } from "./world/router.ts";
import { mobile } from "./mobile/router.ts";
import { matchRoute } from "./routes.ts";
import { helperObject } from "./whose.ts";
import { session } from "./network/computers.ts";
import { CallRing, ChannelAsk, channelFieldsError, CHANNELS, ChannelPut, ChannelSay, ContactId, ContactPut, hookSig, SESSION_HEADER, MAC_ID, MessageAsk, MessageDecide, ModelKeys, PeopleSet, type ChannelName } from "@egg/schema";
import { errorText } from "./http.ts";
import { VaultName, VaultPut } from "./store/vault.ts";

export { HatchlingAgent } from "./agent.ts";
export { Hub } from "./hub.ts";
export { Outbound } from "./net/outbound.ts";
export { Accounts } from "./network/accounts-object.ts";
export { Site } from "./network/site-object.ts";
export { Directory } from "./network/directory-object.ts";
export { World } from "./world/world-object.ts";
export { OwnWorld } from "./own/own-object.ts";
export { MobileRoom } from "./mobile/object.ts";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // A private link, and the one browser that opened it: plan/52-private-links.md.
    const linked = await linkDoor(request, env, url);
    if (linked) return linked;
    const entry = request.method === "GET" ? publicEntry(url) : null;
    if (entry) return entry;
    if (url.pathname === "/" && request.method === "GET") return json({ egg: "cloud", ok: true });
    // The network is open to visitors: it asks for no cloud token.
    const open = (await world(request, env)) ?? (await own(request, env)) ?? (await mobile(request, env)) ?? (await figures(request, env)) ?? (await network(request, env));
    if (open) return open;
    // A copy with no cloud of its own is called at /c/<its id>/...: copy.ts.
    const at = copyPath(url.pathname);
    const route = matchRoute(request.method, at.pathname);
    if (!route || (at.copy && !copyMay(route) && !copyCallback(route))) return fail(404, "unknown route");
    const there = place(env, url, at.copy);
    // A webhook carries no bearer: its address holds the signature instead.
    if (route.name === "hook") {
      if (!env.EGG_CLOUD_TOKEN) return fail(503, "EGG_CLOUD_TOKEN is not set");
      const object = helperObject(at.copy, route.id!);
      const expected = await hookSig(env.EGG_CLOUD_TOKEN, object, route.params.watch ?? "");
      if (!(await sameSecret(route.params.sig ?? "", expected))) return fail(404, "unknown route");
      url.pathname = at.pathname;
      return (await getAgentByName(env.HATCHLING, object)).fetch(new Request(url, request));
    }
    // A source's deliveries, and a sign-in coming back, carry no bearer either.
    const sourced = (await sourceOpen(route, request, env, there)) ?? (await connectOpen(route, url, there));
    if (sourced) return sourced;
    const channel = route.params.channel as ChannelName | undefined;
    if (channel !== undefined && !CHANNELS.includes(channel)) return fail(404, "unknown route");
    // The platform's webhook carries no bearer either: it sends back the secret the worker gave it.
    if (route.name === "channelHook") {
      const hooked = { url: request.url, headers: Object.fromEntries(request.headers), body: await readText(request, 1024 * 1024) };
      const answer = await there.hub.channelHook(channel!, hooked);
      return answer ? new Response(answer.body, { status: answer.status, headers: { "content-type": answer.type } }) : fail(404, "unknown route");
    }
    if (route.name === "channelVoice") {
      const note = await there.hub.channelNote((route.params.note ?? "").replace(/\.mp3$/, ""));
      return note ? new Response(note.bytes as Uint8Array<ArrayBuffer>, { headers: { "content-type": note.type, "content-length": String(note.bytes.length), "cache-control": "private, max-age=600" } }) : fail(404, "unknown route");
    }
    // Callbacks above authenticate separately. Macs use a copy key and, once linked, its account.
    const keyed = await copyOf(request.headers.get("Authorization"));
    const account = keyed ? await session(request, env) : null;
    if (keyed && request.headers.has(SESSION_HEADER) && !account) return fail(403, "Sign in to Opal first");
    const who = copyAsked(route, keyed, at.copy, account !== null);
    if ("refuse" in who) return fail(who.refuse, who.why ?? (who.refuse === 401 ? "unauthorized" : "unknown route"));
    const here = place(env, url, who.copy);
    if (who.copy && route.name !== "catalog" && !await here.hub.admit(account)) return fail(403, "Sign in to Opal first");
    // Each account may give so many helpers a computer.
    if (who.copy && account && route.name === "provision" && !(await env.ACCOUNTS.getByName("all").computer(account, helperObject(who.copy, route.id!)))) return fail(403, "No room for another computer");
    if (!who.copy) {
      const auth = await checkBearer(request.headers.get("Authorization"), env.EGG_CLOUD_TOKEN);
      if (auth === "unconfigured") return fail(503, "EGG_CLOUD_TOKEN is not set");
      if (auth !== "ok") return fail(401, "unauthorized");
    }
    const asked = (await sourceAsked(route, request, url, env, here)) ?? (await walletAsked(route, request, here)) ?? (await loginsAsked(route, request, here)) ?? (await connectionsAsked(route, request, url, here));
    if (asked) return asked;
    const hub = here.hub;
    switch (route.name) {
      case "hookAddress": {
        const watch = route.params.watch!;
        if (!/^[a-zA-Z0-9_-]{1,80}$/.test(watch)) return fail(400, "Invalid trigger");
        const sig = await hookSig(env.EGG_CLOUD_TOKEN, helperObject(here.copy, route.id!), watch);
        return json({ url: `${here.origin}/hook/${route.id}/${watch}/${sig}` });
      }
      case "nudge":
        return hub.fetch(through(request, null));
      case "linkTunnel":
        return hub.fetch(through(request, "tunnel"));
      case "copyLeave":
        return here.copy ? json({ left: await hub.leave() }) : fail(404, "unknown route");
      case "keysList":
        return json(keysAnswer(await hub.modelProviders(), env));
      case "keysPut": {
        const body = ModelKeys.safeParse(await readJson(request, 16 * 1024));
        if (!body.success) return fail(400, "invalid keys", body.error.issues.map((i) => i.message));
        return json({ providers: await hub.putModelKeys(body.data.keys) });
      }
      case "channels":
        return json(await hub.channels());
      case "channelMain": {
        const state = await hub.channelMain(channel!);
        return state ? json(state) : fail(409, "Pair it first");
      }
      case "channelAsk": {
        const body = ChannelAsk.safeParse(await readJson(request, 16 * 1024));
        if (!body.success) return fail(400, "invalid body");
        return json({ sent: await hub.channelAsk(body.data) });
      }
      case "channelAskDrop":
        await hub.channelAskDrop(route.params.ask ?? "");
        return json({ ok: true });
      case "channelAnswers": {
        const body = await readJson(request, 4096) as { mac?: unknown } | null;
        return json({ answers: await hub.channelAnswers(typeof body?.mac === "string" && MAC_ID.test(body.mac) ? body.mac : undefined) });
      }
      case "channelPut": {
        const body = ChannelPut.safeParse(await readJson(request, 32 * 1024));
        if (body.success && channel === "email" && here.copy) {
          const domain = sharedDomain(env);
          if (!domain) return fail(503, "Shared email is not configured");
          body.data.fields = { address: copyAddress(domain, here.copy) };
        }
        const wrong = body.success ? channelFieldsError(channel!, body.data.fields) : "Fill it in";
        if (!body.success || wrong) return fail(400, wrong ?? "Fill it in");
        try {
          return json(await hub.channelConnect(channel!, body.data.fields, here.origin));
        } catch (cause) {
          return fail(400, errorText(cause));
        }
      }
      case "channelPair": {
        const state = await hub.channelPair(channel!);
        return state ? json(state) : fail(409, "Connect it first");
      }
      case "channelDelete":
        return json({ removed: await hub.channelRemove(channel!) });
      case "channelTake": {
        const body = await readJson(request, 4096) as { claimant?: unknown } | null;
        const claimant = typeof body?.claimant === "string" && /^[0-9a-f-]{36}$/.test(body.claimant) ? body.claimant : undefined;
        return json(await hub.channelTake(route.params.message ?? "", claimant));
      }
      case "channelSay": {
        const body = ChannelSay.safeParse(await readJson(request, 64 * 1024));
        if (!body.success) return fail(400, "invalid body");
        return json({ sent: await hub.channelSay(channel!, body.data.text, body.data.reply ?? false, body.data.request, body.data.request ? "reply" : undefined) });
      }
      case "correspondence": return json({receipts:await hub.correspondence(Math.max(0,Number(new URL(request.url).searchParams.get("after")) || 0))});
      case "people":
        return json(await hub.people());
      case "peopleSet": {
        const body = PeopleSet.safeParse(await readJson(request, 4 * 1024));
        return body.success ? json(await hub.peopleSet(body.data.owner)) : fail(400, "invalid body");
      }
      case "contactAdd":
      case "contactPut": {
        const body = ContactPut.safeParse(await readJson(request, 4 * 1024));
        if (!body.success) return fail(400, "Fill it in");
        if (route.name === "contactPut" && !ContactId.safeParse(route.params.contact).success) return fail(404, "No such person");
        const done = route.name === "contactAdd" ? await hub.contactAdd(body.data) : await hub.contactPut(route.params.contact!, body.data);
        return done.ok ? json(done.value) : fail(400, done.error);
      }
      case "contactDelete":
        return json({ removed: await hub.contactRemove(route.params.contact ?? "") });
      case "contactInvite": {
        const done = await hub.contactInvite(route.params.contact ?? "");
        return done.ok ? json(done.value) : fail(404, done.error);
      }
      case "message": {
        const body = MessageAsk.safeParse(await readJson(request, 16 * 1024));
        return body.success ? json(await hub.message(body.data)) : fail(400, "invalid body");
      }
      case "messageDecide": {
        const body = MessageDecide.safeParse(await readJson(request, 16 * 1024));
        return body.success ? json(await hub.messageDecide(route.params.message ?? "", body.data.decision, body.data.text)) : fail(400, "invalid body");
      }
      case "calls":
        return json({ calls: await hub.calls() });
      case "ring": {
        const body = CallRing.safeParse(await readJson(request, 4 * 1024));
        return body.success ? json(await hub.callRing(body.data)) : fail(400, "invalid body");
      }
      case "vaultList":
        return json({ names: await hub.listSecrets() });
      case "vaultPut": {
        const name = VaultName.safeParse(route.params.name);
        const body = VaultPut.safeParse(await readJson(request, 64 * 1024));
        if (!name.success || !body.success) return fail(400, "invalid vault entry", (name.error ?? body.error)?.issues.map((i) => i.message));
        await hub.putSecret(name.data, body.data.value, body.data.hosts);
        return json({ ok: true, name: name.data, hosts: body.data.hosts });
      }
      case "vaultDelete":
        return json({ deleted: await hub.deleteSecret(route.params.name ?? "") });
      default: {
        // Everything under /h/:id belongs to that hatchling's own object: a copy's own, for a copy.
        const agent = await getAgentByName(env.HATCHLING, helperObject(here.copy, route.id!));
        const answer = await agent.fetch(request);
        // A removed computer frees its account's place.
        if (here.copy && account && route.name === "remove" && answer.ok) await env.ACCOUNTS.getByName("all").computerGone(account, helperObject(here.copy, route.id!));
        return answer;
      }
    }
  },

  /** A mail to the hatchling's address, routed here by the owner's domain. Anything not trusted is dropped unanswered. */
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    const event = await readMail(message.raw);
    if (!event) return;
    const domain = sharedDomain(env);
    const copy = mailCopy(domain, message.to);
    if (copy) await env.HUB.getByName(copyHub(copy)).channelEvent("email", event);
    else if (!domain || !message.to.toLowerCase().endsWith(`@${domain}`)) await env.HUB.getByName("egg").channelEvent("email", event);
  },
} satisfies ExportedHandler<Env>;
