// Model calls leave through the worker, which counts their tokens. The machine never holds a model key: the worker
// adds it. An agent the owner signed in to inside the machine sends its own sign-in, and that is passed on as it is.
import { CLAUDE_TOKEN, type ModelProvider } from "@egg/schema";
import type { HatchlingAgent } from "../agent.ts";
import { UsageMeter, usageOfJson } from "./usage.ts";
import { hubOf, whose } from "../whose.ts";

type Agent = DurableObjectStub<HatchlingAgent>;
const STRIP = ["x-api-key", "host", "cookie", "cf-connecting-ip", "cf-ray", "x-forwarded-for", "x-real-ip"];
/** What the machine holds in place of a key. A bearer that is anything else is a sign-in of the machine's own. */
export const STAND_IN = "kept-in-the-worker";

/** Shaped like the provider's own error, so the agent CLI reports it instead of retrying. */
const refuse = (text: string): Response =>
  Response.json({ type: "error", error: { type: "invalid_request_error", message: `Opal: ${text}` } }, { status: 400 });

/** Where each provider is, how its key is sent, and which call is the one that spends tokens. */
type Upstream = { base: (env: Env) => string; auth?: (headers: Headers, key: string) => void; counted: RegExp };
const PROVIDERS: Record<ModelProvider | "chatgpt", Upstream> = {
  anthropic: { base: (env) => env.MODEL_BASE_URL, auth: (h, key) => h.set("x-api-key", key), counted: /^\/v1\/messages\/?$/ },
  openai: { base: () => "https://api.openai.com", auth: (h, key) => h.set("authorization", `Bearer ${key}`), counted: /^\/v1\/responses\/?$/ },
  // Where OpenAI's agent sends its calls when it is signed in with ChatGPT. There is no key for it: sign-in only.
  chatgpt: { base: () => "https://chatgpt.com/backend-api/codex", counted: /^\/responses\/?$/ },
};
const named = (name: string): name is keyof typeof PROVIDERS => Object.hasOwn(PROVIDERS, name);

/**
 * An agent that ignores the address it was given and calls its provider directly still ends up here: the same
 * path the proxy would have had, or null for any other address.
 */
export function directModelPath(url: URL): string | null {
  if (url.hostname === "api.anthropic.com") return `/anthropic${url.pathname}`;
  if (url.hostname === "api.openai.com") return `/openai${url.pathname}`;
  if (url.hostname === "chatgpt.com" && url.pathname.startsWith("/backend-api/codex/")) return `/chatgpt${url.pathname.slice("/backend-api/codex".length)}`;
  return null;
}

/**
 * Claude Code sends a subscription token as a bearer and a key as x-api-key. So a stand-in bearer with no
 * x-api-key means it was started to use the owner's subscription token, which the worker holds.
 */
export const holdsStandInToken = (headers: Headers): boolean => headers.get("authorization") === `Bearer ${STAND_IN}` && !headers.get("x-api-key");

/** The machine's own sign-in, if this request carries one. */
export function ownSignIn(headers: Headers): string | null {
  const bearer = /^Bearer\s+(\S+)$/i.exec(headers.get("authorization") ?? "")?.[1];
  return bearer && bearer !== STAND_IN ? bearer : null;
}

/**
 * `path` is what follows /h/:id/model: the provider, then that provider's own path, for example
 * /openai/v1/responses. A path with no provider in front is Anthropic's, as it always was.
 */
/** `name` is the helper's object: a copy's helper thinks only with what its copy sent (whose.ts). */
export async function modelProxy(request: Request, path: string, search: string, agent: Agent, env: Env, name = ""): Promise<Response> {
  const hub = hubOf(env, name);
  const copy = whose(name).copy !== null;
  const first = /^\/([a-z]+)(\/.*)$/.exec(path);
  const provider = first && named(first[1]!) ? first[1] : "anthropic";
  if (first && provider === first[1]) path = first[2]!;
  const upstreamOf = PROVIDERS[provider];
  const signIn = ownSignIn(request.headers);
  let key: string | null = null;
  let token: string | null = null;
  if (!signIn && provider === "anthropic" && holdsStandInToken(request.headers)) {
    // Claude Code was started with the stand-in for the owner's subscription token. The real one is kept here.
    token = await hub.modelKey(CLAUDE_TOKEN);
    if (!token) return refuse("no Claude subscription token is in Opal's settings");
  } else if (!signIn) {
    if (!upstreamOf.auth) return refuse("this machine is not signed in to ChatGPT. Sign in from its terminal");
    // The key the app sent. An Anthropic key set on the worker itself still works for the owner, never for a copy.
    key = (await hub.modelKey(provider)) ?? (provider === "anthropic" && !copy ? (env as { ANTHROPIC_API_KEY?: string }).ANTHROPIC_API_KEY || null : null);
    if (!key || key === "not-set-yet") return refuse(`no ${provider} key has been sent from Opal's settings, and this machine is not signed in`);
  }
  const counted = request.method === "POST" && upstreamOf.counted.test(path);
  if (counted) {
    const gate = await agent.modelGate();
    if (!gate.ok) return refuse(gate.text);
  }
  const headers = new Headers(request.headers);
  for (const name of STRIP) headers.delete(name);
  if (token) headers.set("authorization", `Bearer ${token}`);
  else if (key) {
    headers.delete("authorization");
    upstreamOf.auth!(headers, key);
  }
  const upstream = await fetch(`${upstreamOf.base(env)}${path}${search}`, { method: request.method, headers, body: request.body, redirect: "manual" });
  if (!counted || !upstream.ok || !upstream.body) return upstream;

  if (!(upstream.headers.get("content-type") ?? "").includes("text/event-stream")) {
    // A whole message, bounded by its max_tokens.
    const body = await upstream.text();
    await agent.spend(usageOfJson(body));
    return new Response(body, upstream);
  }
  const meter = new UsageMeter();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();
  let reported = false;
  const report = async (): Promise<void> => {
    if (reported) return;
    reported = true;
    await agent.spend(meter.total);
  };
  // Tokens are reported when the stream ends, and also when the machine hangs up early.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        await report();
        controller.close();
        return;
      }
      meter.push(decoder.decode(value, { stream: true }));
      controller.enqueue(value);
    },
    async cancel(reason) {
      await reader.cancel(reason);
      await report();
    },
  });
  return new Response(body, upstream);
}
