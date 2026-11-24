// Model calls leave through the worker. The machine never holds a provider key; the worker adds it and counts tokens.
import { MODEL_PROVIDERS, type ModelProvider } from "@egg/schema";
import type { HatchlingAgent } from "../agent.ts";
import { UsageMeter, usageOfJson } from "./usage.ts";

type Agent = DurableObjectStub<HatchlingAgent>;
const STRIP = ["x-api-key", "authorization", "host", "cookie", "cf-connecting-ip", "cf-ray", "x-forwarded-for", "x-real-ip"];

/** Shaped like the provider's own error, so the agent CLI reports it instead of retrying. */
const refuse = (text: string): Response =>
  Response.json({ type: "error", error: { type: "invalid_request_error", message: `Egg: ${text}` } }, { status: 400 });

/** Where each provider is, how its key is sent, and which call is the one that spends tokens. */
const PROVIDERS: Record<ModelProvider, { base: (env: Env) => string; auth: (headers: Headers, key: string) => void; counted: RegExp }> = {
  anthropic: { base: (env) => env.MODEL_BASE_URL, auth: (h, key) => h.set("x-api-key", key), counted: /^\/v1\/messages\/?$/ },
  openai: { base: () => "https://api.openai.com", auth: (h, key) => h.set("authorization", `Bearer ${key}`), counted: /^\/v1\/responses\/?$/ },
};

/**
 * `path` is what follows /h/:id/model: the provider, then that provider's own path, for example
 * /openai/v1/responses. A path with no provider in front is Anthropic's, as it always was.
 */
export async function modelProxy(request: Request, path: string, search: string, agent: Agent, env: Env): Promise<Response> {
  const named = /^\/([a-z]+)(\/.*)$/.exec(path);
  const provider = (named && (MODEL_PROVIDERS as readonly string[]).includes(named[1]!) ? named[1] : "anthropic") as ModelProvider;
  if (named && provider === named[1]) path = named[2]!;
  const upstreamOf = PROVIDERS[provider];
  // The key the app sent. An Anthropic key set on the worker itself still works, for older setups.
  const key = (await env.HUB.getByName("egg").modelKey(provider)) ?? (provider === "anthropic" ? (env as { ANTHROPIC_API_KEY?: string }).ANTHROPIC_API_KEY || null : null);
  if (!key || key === "not-set-yet") return refuse(`no ${provider} key has been sent from Egg's settings`);
  const counted = request.method === "POST" && upstreamOf.counted.test(path);
  if (counted) {
    const gate = await agent.modelGate();
    if (!gate.ok) return refuse(gate.text);
  }
  const headers = new Headers(request.headers);
  for (const name of STRIP) headers.delete(name);
  upstreamOf.auth(headers, key);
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
