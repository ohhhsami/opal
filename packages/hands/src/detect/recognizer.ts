// Wraps the MediaPipe gesture recogniser: hand landmarks plus its gesture label,
// two hands, GPU first with a CPU fallback. Runs in a worker or on the main thread.
import { FilesetResolver, GestureRecognizer, type GestureRecognizerResult } from "@mediapipe/tasks-vision";
import type { HandObservation, LandmarkFrame } from "../types.ts";

export type Delegate = "GPU" | "CPU";
export type Recognizer = {
  delegate(): Delegate;
  detect(source: TexImageSource, tMs: number): LandmarkFrame;
  close(): void;
};

export type RecognizerUrls = {
  wasm: string;
  model: string;
  /** True inside a module worker, where the wasm loader must be an ES module. */
  useModule: boolean;
};

function toFrame(result: GestureRecognizerResult, t: number): LandmarkFrame {
  const hands: HandObservation[] = result.landmarks.map((lm, i) => {
    const side = result.handedness[i]?.[0];
    const gesture = result.gestures[i]?.[0];
    return {
      landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      handedness: side?.categoryName === "Left" ? "Left" : "Right",
      score: side?.score ?? 0,
      hint: gesture ? { name: gesture.categoryName, score: gesture.score } : undefined,
    };
  });
  return { t, hands };
}

export async function createRecognizer(urls: RecognizerUrls): Promise<Recognizer> {
  const fileset = await FilesetResolver.forVisionTasks(urls.wasm, urls.useModule);
  const create = (delegate: Delegate) =>
    GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: urls.model, delegate },
      runningMode: "VIDEO",
      numHands: 2,
    });

  let delegate: Delegate = "GPU";
  let task: GestureRecognizer;
  try {
    task = await create("GPU");
  } catch {
    delegate = "CPU";
    task = await create("CPU");
  }

  let pending: Promise<void> | null = null;
  let failed: unknown = null;
  let ran = false;

  return {
    delegate: () => delegate,
    detect(source, t) {
      if (failed) throw failed;
      if (pending) return { t, hands: [] };
      try {
        const frame = toFrame(task.recognizeForVideo(source, t), t);
        ran = true;
        return frame;
      } catch (err) {
        // Some GPUs only fail on the first real frame. Rebuild on the CPU once.
        if (ran || delegate === "CPU") throw err;
        delegate = "CPU";
        try {
          task.close();
        } catch {
          // Already broken.
        }
        pending = create("CPU").then(
          (next) => {
            task = next;
            pending = null;
          },
          (cpuErr: unknown) => {
            failed = cpuErr;
            pending = null;
          },
        );
        return { t, hands: [] };
      }
    },
    close() {
      task.close();
    },
  };
}
