// Models belong to the page. Microphone, playback and conversation state belong to a single voice session.
type Kind = "hear" | "speak";
type Reply = { id: number; ok?: boolean; error?: string; text?: string; audio?: Float32Array; rate?: number };
type Progress = { type: "progress"; share: number };
const models = new Map<Kind, SpeechModel>();

class SpeechModel {
  readonly name: string;
  readonly voice: string;
  readonly loaded: Promise<Reply>;
  private worker: Worker;
  private waiting = new Map<number, (reply: Reply) => void>();
  private listeners = new Set<() => void>();
  private progress = new Set<(share: number) => void>();
  private share = 0;
  private next = 0;
  private stopped = "";
  private kind: Kind;
  private loadTimer?: ReturnType<typeof setTimeout>;

  constructor(kind: Kind, name: string, voice: string) {
    this.kind = kind;
    this.name = name;
    this.voice = voice;
    this.worker = kind === "hear"
      ? new Worker(new URL("./hear.worker.ts", import.meta.url), { type: "module" })
      : new Worker(new URL("./speak.worker.ts", import.meta.url), { type: "module" });
    this.worker.onerror = this.worker.onmessageerror = () => this.close();
    this.worker.onmessage = (event: MessageEvent<Reply | Progress>) => {
      if (this.stopped) return;
      const r = event.data;
      if ("type" in r) {
        this.share = r.share;
        this.watchLoad();
        for (const fn of this.progress) fn(r.share);
      } else this.waiting.get(r.id)?.(r);
    };
    this.watchLoad();
    this.loaded = this.call({ type: "load", model: name, voice }).then(result => {
      clearTimeout(this.loadTimer);
      this.share = 0;
      if (!result.ok) this.close();
      return result;
    });
  }

  private watchLoad() {
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => this.close(this.kind === "hear" ? "Speech recognition stopped responding" : "The speaking model stopped responding"), this.kind === "hear" ? 90_000 : 180_000);
  }

  watch(stopped: () => void, fetched?: (share: number) => void) {
    this.listeners.add(stopped);
    if (fetched) {
      this.progress.add(fetched);
      if (this.share) fetched(this.share);
    }
    return () => { this.listeners.delete(stopped); if (fetched) this.progress.delete(fetched); };
  }

  call(body: Record<string, unknown>, move: Transferable[] = []): Promise<Reply> {
    const id = ++this.next;
    return new Promise(resolve => {
      if (this.stopped) return resolve({ id, error: this.stopped });
      const timer = body.type === "load" ? undefined : setTimeout(() => {
        this.close(this.kind === "hear" ? "Speech recognition stopped responding" : "The speaking model stopped responding");
      }, 60_000);
      this.waiting.set(id, r => { clearTimeout(timer); this.waiting.delete(id); resolve(r); });
      try { this.worker.postMessage({ id, ...body }, move); }
      catch { this.close(); }
    });
  }

  close(reason = this.kind === "hear" ? "The voice model stopped" : "The speaking model stopped") {
    if (this.stopped) return;
    this.stopped = reason;
    if (models.get(this.kind) === this) models.delete(this.kind);
    clearTimeout(this.loadTimer);
    this.worker.terminate();
    for (const [id, done] of this.waiting) done({ id, error: reason });
    for (const fn of this.listeners) fn();
    this.listeners.clear();
    this.progress.clear();
  }
}

export function speechModel(kind: Kind, model: string, voice = ""): SpeechModel {
  const last = models.get(kind);
  if (last?.name === model && last.voice === voice) return last;
  last?.close();
  const next = new SpeechModel(kind, model, voice);
  models.set(kind, next);
  return next;
}

export function closeSpeechModels(): void {
  for (const model of models.values()) model.close();
}
