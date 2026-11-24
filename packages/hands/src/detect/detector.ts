// Picks where detection runs: a module worker if the browser allows it, else the page.
import type { LandmarkFrame } from "../types.ts";
import type { FromWorker, ToWorker } from "./protocol.ts";
import type { RecognizerUrls } from "./recognizer.ts";

export type Detector = {
  where: "worker" | "main";
  delegate: "GPU" | "CPU";
  detect(video: HTMLVideoElement, tMs: number): Promise<LandmarkFrame>;
  close(): void;
};

type Urls = Pick<RecognizerUrls, "wasm" | "model">;

const WORKER_START_MS = 20000;

function workerSupported(): boolean {
  return (
    typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap === "function"
  );
}

function createWorkerDetector(urls: Urls): Promise<Detector> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./detector.worker.ts", import.meta.url), { type: "module" });
    const send = (msg: ToWorker, transfer: Transferable[] = []) => worker.postMessage(msg, transfer);
    let ready = false;
    let waiting: { resolve: (f: LandmarkFrame) => void; reject: (e: Error) => void } | null = null;

    const fail = (err: Error) => {
      if (!ready) {
        clearTimeout(timer);
        worker.terminate();
        reject(err);
      } else if (waiting) {
        waiting.reject(err);
        waiting = null;
      }
    };
    const timer = setTimeout(() => fail(new Error("worker start timed out")), WORKER_START_MS);

    worker.addEventListener("error", (event) => fail(new Error(event.message || "worker failed")));
    worker.addEventListener("message", (event: MessageEvent<FromWorker>) => {
      const msg = event.data;
      if (msg.type === "error") {
        fail(new Error(msg.message));
      } else if (msg.type === "result") {
        waiting?.resolve(msg.frame);
        waiting = null;
      } else {
        ready = true;
        clearTimeout(timer);
        resolve({
          where: "worker",
          delegate: msg.delegate,
          async detect(video, t) {
            const bitmap = await createImageBitmap(video);
            return new Promise<LandmarkFrame>((res, rej) => {
              waiting = { resolve: res, reject: rej };
              send({ type: "frame", t, bitmap }, [bitmap]);
            });
          },
          close() {
            send({ type: "close" });
            setTimeout(() => worker.terminate(), 200);
          },
        });
      }
    });
    send({ type: "init", ...urls });
  });
}

async function createMainDetector(urls: Urls): Promise<Detector> {
  const { createRecognizer } = await import("./recognizer.ts");
  const recognizer = await createRecognizer({ ...urls, useModule: false });
  return {
    where: "main",
    delegate: recognizer.delegate(),
    detect: async (video, t) => recognizer.detect(video, t),
    close: () => recognizer.close(),
  };
}

export async function createDetector(urls: Urls, allowWorker = true): Promise<Detector> {
  if (allowWorker && workerSupported()) {
    try {
      return await createWorkerDetector(urls);
    } catch {
      // Fall through to the main thread.
    }
  }
  return createMainDetector(urls);
}
