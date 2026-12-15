// One WebRTC link to a GPT-Live session: microphone up, voice down, JSON events on a data channel.
import type { AppStatus } from "@egg/schema";
import type { Turn } from "./turns.ts";

export type TrackLike = { enabled: boolean; stop(): void };
export type StreamLike = { getTracks(): TrackLike[] };
type Listener = (event: { data?: unknown; streams?: readonly StreamLike[] }) => void;
export type ChannelLike = { readyState: string; send(data: string): void; close(): void; addEventListener(type: string, fn: Listener): void };
export type PeerLike = {
  connectionState: string;
  iceGatheringState: string;
  localDescription: { sdp: string } | null;
  addTrack(track: TrackLike, stream: StreamLike): unknown;
  createDataChannel(label: string): ChannelLike;
  createOffer(): Promise<{ type?: string; sdp?: string }>;
  setLocalDescription(description: { type?: string; sdp?: string }): Promise<void>;
  setRemoteDescription(description: { type: "answer"; sdp: string }): Promise<void>;
  addEventListener(type: string, fn: Listener): void;
  close(): void;
};

/** What the link needs from the browser. Injected so it can be tested without one. */
export type LinkDeps = {
  RTCPeerConnection: new () => PeerLike;
  getUserMedia: (constraints: { audio: Record<string, unknown> }) => Promise<StreamLike>;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  /** Plays the voice. Returns how to stop it: at once, or fading to silence over `fadeMs`. */
  playRemote: (stream: StreamLike) => (fadeMs?: number) => void | Promise<void>;
};

export type ServerEvent = { type: string; [key: string]: unknown };

export type Link = {
  sessionId: string;
  /** The Apps snapshot already in both initial prompts. */
  apps?: AppStatus;
  /** "codex" when the daemon opened it through Codex on the ChatGPT sign-in. Its tools then come by `calls`. */
  via?: "codex";
  /** Where the page answers Codex's tool calls and waits for the next. */
  calls?: string;
  mic: StreamLike;
  remote(): StreamLike | null;
  /** False when the channel is not open. */
  send(event: Record<string, unknown>): boolean;
  /** Start receiving. Events that arrived since the session started are delivered first. */
  listen(onMessage: (event: ServerEvent) => void, onDrop: (reason: string) => void): void;
  shut(): void;
  /** The voice fades to silence over `ms`, and stays silent. The link stays open. */
  fade(ms: number): Promise<void>;
};

export const EVENTS_CHANNEL = "oai-events";
export const ICE_TIMEOUT_MS = 10_000;
export const START_TIMEOUT_MS = 15_000;

function iceComplete(pc: PeerLike): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ICE_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState !== "complete") return;
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Opens a link and resolves once the session has started. The API key never reaches the page. */
export async function openLink(request: { sessionUrl: string; micDeviceId?: string; resume?: Turn[] }, deps: LinkDeps): Promise<Link> {
  const mic = await deps.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(request.micDeviceId ? { deviceId: { exact: request.micDeviceId } } : {}) },
  });
  const pc = new deps.RTCPeerConnection();
  let channel: ChannelLike | null = null;
  let remote: StreamLike | null = null;
  let stopAudio: (fadeMs?: number) => void | Promise<void> = () => {};
  let shut = false;
  let dropped: string | null = null;
  let onMessage: ((event: ServerEvent) => void) | null = null;
  let onDrop: ((reason: string) => void) | null = null;
  const waiting: ServerEvent[] = [];
  let started!: (id: string) => void;
  let failed!: (error: Error) => void;
  const ready = new Promise<string>((resolve, reject) => {
    started = resolve;
    failed = reject;
  });
  ready.catch(() => {});

  const drop = (reason: string) => {
    if (shut || dropped !== null) return;
    dropped = reason;
    failed(new Error(`voice link dropped: ${reason}`));
    onDrop?.(reason);
  };
  const close = () => {
    if (shut) return;
    shut = true;
    stopAudio();
    for (const track of mic.getTracks()) track.stop();
    channel?.close();
    pc.close();
  };

  try {
    // The caller enables audio only after any newer Apps update has been delivered.
    for (const track of mic.getTracks()) { track.enabled = false; pc.addTrack(track, mic); }
    pc.addEventListener("track", (event) => {
      const stream = event.streams?.[0];
      if (!stream || remote) return;
      remote = stream;
      stopAudio = deps.playRemote(stream);
    });
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") drop("connection_lost");
    });
    // The events channel must exist before the offer is made.
    channel = pc.createDataChannel(EVENTS_CHANNEL);
    channel.addEventListener("message", (event) => {
      let message: ServerEvent;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!message || typeof message.type !== "string") return;
      if (message.type === "session.started") started(String((message.session as { id?: unknown } | undefined)?.id ?? ""));
      if (onMessage) onMessage(message);
      else waiting.push(message);
    });
    channel.addEventListener("close", () => drop("connection_lost"));
    let channelOpen = false;
    let onOpen: (() => void) | null = null;
    channel.addEventListener("open", () => { channelOpen = true; onOpen?.(); });

    await pc.setLocalDescription(await pc.createOffer());
    await iceComplete(pc);
    const sdp = pc.localDescription?.sdp;
    if (!sdp) throw new Error("no SDP offer");
    const response = await deps.fetch(request.sessionUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sdp, ...(request.resume?.length ? { resume: request.resume } : {}) }),
    });
    if (!response.ok) {
      // The daemon says why in plain words. Pass that on, not a number.
      const why = await Promise.resolve().then(() => response.json()).then((j: unknown) => { const e = (j as { error?: unknown } | null)?.error; return typeof e === "string" ? e : ""; }, () => "");
      throw new Error(why || `voice session refused (${response.status})`);
    }
    const answer = (await response.json()) as { sdp?: string; sessionId?: string; via?: unknown; calls?: unknown; apps?: AppStatus };
    if (!answer.sdp) throw new Error("voice session returned no answer");
    await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    // Through Codex the daemon already knows the session started: an open channel is enough.
    const viaCodex = answer.via === "codex";
    if (viaCodex) { onOpen = () => started(answer.sessionId ?? ""); if (channelOpen) onOpen(); }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("voice session did not start")), START_TIMEOUT_MS);
    });
    const startedId = await Promise.race([ready, late]).finally(() => clearTimeout(timer));

    return {
      sessionId: answer.sessionId || startedId,
      apps: answer.apps,
      ...(viaCodex ? { via: "codex" as const, ...(typeof answer.calls === "string" ? { calls: answer.calls } : {}) } : {}),
      mic,
      remote: () => remote,
      send(event) {
        if (shut || channel?.readyState !== "open") return false;
        channel.send(JSON.stringify(event));
        return true;
      },
      listen(message, dropHandler) {
        onMessage = message;
        onDrop = dropHandler;
        for (const event of waiting.splice(0)) message(event);
        if (dropped !== null) dropHandler(dropped);
      },
      shut: close,
      fade: async (ms) => { await stopAudio(ms); },
    };
  } catch (error) {
    close();
    throw error;
  }
}
