import { warmDetector } from "./detector.ts";
import { speechModel } from "./speech-models.ts";

/** No microphone, playback or voice session. Retry a failed worker in the background. */
export function keepSpeechWarm(hear: string, speak: string, voice: string) {
  const prepare = () => {
    warmDetector();
    try { if (hear) speechModel("hear", hear); } catch { /* a blocked worker can be retried */ }
    try { if (speak) speechModel("speak", speak, voice); } catch { /* independent of hearing */ }
  };
  prepare();
  const timer = setInterval(prepare, 60_000);
  return () => clearInterval(timer);
}
