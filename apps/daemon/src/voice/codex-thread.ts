// One unused, read-only drawer for the open workspace. It has no audio, transcript or pending page calls.
import { openCodexRpc, type CodexRpc } from "../runs/codex-rpc.ts";
import { HttpError } from "../http/router.ts";

export type PageTool = { name: string; description: string; parameters: Record<string, unknown> };
export type Drawer = { command: string[]; cwd: string; drawer: string; tools: PageTool[] };
type Thread = { rpc: CodexRpc; threadId: string };

export const dynamicTool = (t: PageTool) => ({ type: "function" as const, name: t.name, description: t.description, inputSchema: t.parameters });

export async function openDrawer(o: Drawer): Promise<Thread> {
  const rpc = await openCodexRpc(o.command).catch(() => { throw new HttpError(502, "Codex did not start"); });
  const timer = setTimeout(() => rpc.close(), 20_000);
  try {
    const { thread } = await rpc.request<{ thread: { id: string } }>("thread/start", {
      ephemeral: true, cwd: o.cwd, sandbox: "read-only", approvalPolicy: "never",
      developerInstructions: o.drawer, dynamicTools: o.tools.map(dynamicTool), config: { model_reasoning_effort: "low", features: { apps: false, shell_tool: false } },
    });
    return { rpc, threadId: thread.id };
  } catch (e) {
    rpc.close();
    throw new HttpError(502, `Voice did not start: ${(e as Error).message}`);
  } finally { clearTimeout(timer); }
}

export class VoiceStandby {
  private spare?: { key: string; thread: Promise<Thread> };

  prepare(o: Drawer) {
    const key = JSON.stringify([o.command, o.cwd, o.drawer, o.tools]);
    if (this.spare?.key === key) return this.spare.thread;
    this.clear();
    const thread = openDrawer(o);
    this.spare = { key, thread };
    const forget = () => { if (this.spare?.thread === thread) this.spare = undefined; };
    void thread.then(t => t.rpc.onEnd(forget), forget);
    return thread;
  }

  async take(o: Drawer): Promise<Thread> {
    const pending = this.prepare(o);
    this.spare = undefined;
    // Ownership passes to just this session. A reconnect or thread switch needs another fresh drawer.
    this.prepare(o);
    const t = await pending;
    return t.rpc.closed ? openDrawer(o) : t;
  }

  clear() {
    const unused = this.spare;
    this.spare = undefined;
    void unused?.thread.then(t => t.rpc.close(), () => {});
  }
}
