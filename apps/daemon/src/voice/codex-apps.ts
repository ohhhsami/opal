import type { AppStatus } from "@egg/schema";
import { hasApps, liveApps, SILENT } from "@egg/voice/node";
import type { CodexRpc } from "../runs/codex-rpc.ts";

export type VoiceApps = { apps?: AppStatus; watchApps?: (onChange: (status: AppStatus) => void) => () => void };

/** Watch before taking the spare. The daemon updates its two Codex contexts
 * directly, even when the page is between polls or reconnecting (E9, E10). */
export function codexApps({ apps, watchApps }: VoiceApps, failed: () => void) {
  const snapshots = liveApps(apps);
  let send: ((status: AppStatus) => Promise<void>) | undefined;
  const unsubscribe = watchApps?.(status => {
    if (snapshots.accept(status)) void send?.(status).catch(failed);
  });
  return {
    async start(rpc: CodexRpc, threadId: string) {
      send = async status => {
        const text = SILENT + " " + status.facts;
        const items = [{ type: "message", role: "developer", content: [{ type: "input_text", text }] }];
        await Promise.all([
          rpc.request("thread/realtime/appendText", { threadId, text, role: "developer" }),
          // Older servers can still receive the realtime note and subsequent tool answers.
          rpc.request("thread/inject_items", { threadId, items }).catch(() => undefined),
        ]);
      };
      const latest = snapshots.latest();
      if (latest && latest.revision !== apps?.revision) await send(latest);
    },
    result(value: unknown) {
      const previous = snapshots.latest();
      const current = snapshots.result(value);
      // A named website can supply extra facts on a direct status check.
      if (hasApps(current) && current.facts !== previous?.facts) void send?.(current).catch(failed);
      return current;
    },
    stop() { send = undefined; unsubscribe?.(); },
  };
}
