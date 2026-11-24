// Module worker: runs detection off the UI thread. Frames arrive as ImageBitmaps
// and only landmarks go back. Nothing leaves the machine.
import type { FromWorker, ToWorker } from "./protocol.ts";
import { createRecognizer, type Recognizer } from "./recognizer.ts";

type Scope = {
  importScripts?: (...urls: string[]) => void;
  postMessage(message: FromWorker): void;
  addEventListener(type: "message", listener: (event: MessageEvent<ToWorker>) => void): void;
  close(): void;
};
const scope = self as unknown as Scope;

let recognizer: Recognizer | null = null;

/** A bundler may emit this file as a classic worker. Then the classic wasm loader is the one to use. */
function isModuleWorker(): boolean {
  try {
    scope.importScripts?.();
    return typeof scope.importScripts !== "function";
  } catch {
    return true;
  }
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

scope.addEventListener("message", (event) => {
  const msg = event.data;
  if (msg.type === "init") {
    createRecognizer({ wasm: msg.wasm, model: msg.model, useModule: isModuleWorker() }).then(
      (r) => {
        recognizer = r;
        scope.postMessage({ type: "ready", delegate: r.delegate() });
      },
      (err: unknown) => scope.postMessage({ type: "error", message: message(err) }),
    );
  } else if (msg.type === "frame") {
    try {
      const frame = recognizer ? recognizer.detect(msg.bitmap, msg.t) : { t: msg.t, hands: [] };
      scope.postMessage({ type: "result", frame });
    } catch (err) {
      scope.postMessage({ type: "error", message: message(err) });
    } finally {
      msg.bitmap.close();
    }
  } else {
    recognizer?.close();
    scope.close();
  }
});
