// The terminal: one command in the machine, its output streamed back as server-sent events.
import { errorText, sse } from "../http.ts";
import { USER, WORKSPACE } from "./env.ts";
import type { Machine } from "./machine.ts";

const LIMIT_SECONDS = "1800";

/** Events: {type:"out",text} as output arrives, then {type:"exit",code}. {type:"error",text} if the machine fails. */
export function terminal(machine: Machine, command: string): Response {
  let process: ExecProcess | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  const decoder = new TextDecoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await machine.wake();
        machine.touch();
        // timeout also stops the command's children. Exit code 124 means it ran out of time.
        process = await machine.container.exec(["timeout", "--kill-after=10", LIMIT_SECONDS, "bash", "-c", command], { cwd: WORKSPACE, env: machine.env(), user: USER, stderr: "combined" });
        reader = (process.stdout as ReadableStream<Uint8Array>).getReader();
      } catch (cause) {
        controller.enqueue(sse({ type: "error", text: errorText(cause) }));
        controller.close();
      }
    },
    async pull(controller) {
      if (!reader || !process) return;
      const { done, value } = await reader.read();
      if (!done) {
        controller.enqueue(sse({ type: "out", text: decoder.decode(value, { stream: true }) }));
        return;
      }
      controller.enqueue(sse({ type: "exit", code: await process.exitCode }));
      controller.close();
      machine.touch();
    },
    cancel() {
      process?.kill();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
}
