// The voice engine contract. The app talks to this, never to a vendor API.

/** A function tool in the Responses function schema. */
export type FunctionTool = {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict: boolean;
};

export type VoiceStatus = "connecting" | "live" | "standby" | "reconnecting" | "closed";

export type VoiceEvent =
  | { type: "status"; status: VoiceStatus; sessionId?: string; reason?: string }
  /** A fragment of the user's live transcript. Group fragments with `bubbler`. */
  | { type: "user"; delta: string; startMs?: number; endMs?: number }
  /** A fragment of what the voice is saying. */
  | { type: "assistant"; delta: string; startMs?: number; endMs?: number }
  /** The microphone is hearing the user. */
  | { type: "listening"; on: boolean }
  /** The voice is audible. */
  | { type: "speaking"; on: boolean }
  | { type: "tool"; phase: "start" | "done" | "failed"; id: string; name: string; args?: unknown; result?: unknown; error?: string }
  | { type: "error"; message: string; code?: string; fatal: boolean };

/** Runs a page tool in the page. A thrown error goes back to the drawer as the tool's result. */
export type ToolCallHandler = (name: string, args: unknown) => Promise<unknown>;

export type ConnectOptions = {
  /** The daemon route that trades an SDP offer for an answer. */
  sessionUrl: string;
  micDeviceId?: string;
  /** Extra behaviour for this session, on top of what the daemon set at creation. */
  instructions?: string;
  /** The tools the page can run. Calls to anything else are refused. */
  tools?: FunctionTool[];
  onToolCall: ToolCallHandler;
  onEvent: (event: VoiceEvent) => void;
};

export type VoiceSession = {
  setMuted(muted: boolean): void;
  /** Silent context: what is on screen, what the user points at. */
  pushContext(text: string): void;
  /** Have the voice say this in its own words. */
  say(text: string): void;
  /** Change behaviour or require exact wording. Can interrupt speech. */
  instruct(text: string): void;
  /** A typed turn. Behaves like a spoken one. */
  sendText(text: string): void;
  /** With `fadeMs`, the voice fades to silence over that long first, so it never stops mid-word. */
  close(options?: { fadeMs?: number }): Promise<void>;
  /** 0 to 1. */
  micLevel(): number;
  /** 0 to 1. */
  outLevel(): number;
  /** How loud the microphone or the voice is at each of BANDS pitches (bands.ts), into `into`. */
  bands(which: "mic" | "out", into: Float32Array): void;
};

export type VoiceEngine = { connect(options: ConnectOptions): Promise<VoiceSession> };
