// Model calls leave through the worker. The machine never holds a provider key; the worker adds it and counts tokens.
import type { HatchlingAgent } from "../agent.ts";
import { UsageMeter, usageOfJson } from "./usage.ts";

type Agent = DurableObjectStub<HatchlingAgent>;
const STRIP = ["x-api-key", "authorization", "host", "cookie", "cf-connecting-ip", "cf-ray", "x-forwarded-for", "x-real-ip"];

/** Shaped like the provider's own error, so the agent CLI reports it instead of retrying. */
const refuse = (text: string): Response =>
  Response.json({ type: "error", error: { type: "invalid_request_error", message: `Egg: ${text}` } }, { status: 400 });

/** `path` is what follows /h/:id/model, for example /v1/messages. */
export async function modelProxy(request: Request, path: string, search: string, agent: Agent, env: Env): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return refuse("the worker has no model key");
  const counted = request.method === "POST" && /^\/v1\/messages\/?$/.test(path);
  if (counted) {
    const gate = await agent.modelGate();
    if (!gate.ok) return refuse(gate.text);
  }
  const headers = new Headers(request.headers);
  for (const name of STRIP) headers.delete(name);
  headers.set("x-api-key", env.ANTHROPIC_API_KEY);
  const upstream = await fetch(`${env.MODEL_BASE_URL}${path}${search}`, { method: request.method, headers, body: request.body, redirect: "manual" });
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
