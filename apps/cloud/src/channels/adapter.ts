// The one shape every chat channel has. An adapter knows its platform: how to prove a call came from it, what a
// message looks like, and how to send one. Pairing, who answers and approvals are shared: channels/phone.ts.

export type Button = { text: string; data: string };
/** What the owner typed in Settings, plus what connecting added. Sealed as one value. */
export type Creds = Record<string, string>;
/** What an adapter needs besides the chat's id to reach it again: a thread, a service address. Not secret. */
export type Ref = Record<string, string>;
export type To = { chat: string; ref: Ref };

/** Sound as bytes, with its media type. */
export type Sound = { bytes: Uint8Array; type: string };
/** A voice note ready to send. `keep` gives it an address under the worker for ten minutes, for a platform that fetches. */
export type Note = Sound & { ms: number; keep(): Promise<string> };
/** A voice note longer than this is not heard. */
export const VOICE_SECONDS = 300;
export const VOICE_BYTES = 8 * 1024 * 1024;

/** What a platform's call means to Egg. Anything that is not a private text, a voice note or a button press is "other". */
export type Incoming =
  | { kind: "text"; id: string; chat: string; text: string; at?: string; ref?: Ref }
  /** A voice note. `voice` is what `hear` needs to fetch it. `forwarded` when it is someone else's, passed on. */
  | { kind: "voice"; id: string; chat: string; voice: Ref; seconds: number; forwarded?: boolean; ref?: Ref }
  | { kind: "button"; id: string; chat: string; data: string; ref?: Ref; press?: Ref }
  | { kind: "other"; id: string; chat: string | null }
  /** A phone call ringing: plan/40-calls.md. `chat` is the caller's number, null when it gave none. */
  | { kind: "call"; id: string; chat: string | null; session: string };

/** A call to the channel's address, as it arrived. The body is kept as text: signatures are over the bytes. */
export type Hooked = { url: string; headers: Record<string, string>; body: string };
export type Answer = { status: number; body: string; type: string };
/** `answer` is what the platform wants back, when it is not a plain ok. */
export type Received = { events: Incoming[]; answer?: Answer };
/** `shown` is public: the bot's name and what a link to it needs. `creds` is sealed. */
export type Connected = { bot: string; creds: Creds; shown?: Ref };

export interface Adapter {
  /** False when the platform has no buttons: an approval is then answered with 1, 2 or 3. */
  readonly buttons: boolean;
  /** The longest `data` a button can carry, in bytes. */
  readonly buttonBytes: number;
  /** True when what is sent is said aloud: an approval then ends with words to say, not numbers to type. */
  readonly spoken?: boolean;
  /** "digits" when the pairing code must be keyed on a phone. */
  readonly code?: "digits";
  /** Checks what the owner typed with the platform. Throws in the owner's words when it is wrong. */
  connect(fields: Creds, hook: string): Promise<Connected>;
  remove?(creds: Creds): Promise<void>;
  /** null means the caller is not the platform. `creds` is null before a bot is connected. */
  receive(hooked: Hooked, creds: Creds | null): Promise<Received | null>;
  send(creds: Creds, to: To, text: string, buttons?: Button[]): Promise<void>;
  typing?(creds: Creds, to: To): Promise<void>;
  /** A voice note's bytes, on a platform that has voice notes. null when it cannot be had or is too big. */
  hear?(creds: Creds, voice: Ref): Promise<Sound | null>;
  /** Sends a voice note, with its words where the platform shows them. */
  speak?(creds: Creds, to: To, note: Note, text: string): Promise<void>;
  /** After a button was pressed: puts `text` where the buttons were. Without it the text is sent as a message. */
  settle?(creds: Creds, to: To, press: Ref, text: string): Promise<void>;
  /** A link that opens the chat with the code in it, when the platform has one. */
  link?(bot: string, shown: Ref, code: string): string | null;
  /** The person's profile picture, small, where the platform gives one. Fetched here: its address may hold a secret. */
  picture?(creds: Creds, chat: string): Promise<Picture | null>;
}

/** A profile picture as a data URL, small enough to keep beside a contact. */
export type Picture = string;
/** Pictures past this are not kept: a face for a sign across the room needs very little. */
export const PICTURE_BYTES = 96 * 1024;

/** Fetches an image and gives it back as a data URL, or null when it is not one or too big. */
export async function pictureAt(fetcher: typeof fetch, url: string): Promise<Picture | null> {
  if (!/^https:\/\//.test(url)) return null;
  const response = await fetcher.call(globalThis, url, { redirect: "follow" }).catch(() => null);
  const type = response?.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
  if (!response?.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > PICTURE_BYTES) return null;
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(text)}`;
}

/** The bytes at an address, or null when there are none or too many. */
export async function soundAt(fetcher: typeof fetch, url: string, init: RequestInit = {}, fallback = "audio/ogg"): Promise<Sound | null> {
  const response = await fetcher.call(globalThis, url, init).catch(() => null);
  if (!response?.ok || Number(response.headers.get("content-length") ?? 0) > VOICE_BYTES) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > VOICE_BYTES) return null;
  const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
  return { bytes, type: /^audio\//.test(type) ? type : fallback };
}

export const OK: Answer = { status: 200, body: `{"ok":true}`, type: "application/json" };

export class ChannelError extends Error {}
/** The destination was never contacted, or explicitly rejected the send. */
export class SendRefused extends ChannelError {}

/** Cuts a long reply at a paragraph, a line or a space, so no piece passes the platform's limit. */
export function splitText(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = [window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(" ")].find((i) => i > max / 2) ?? max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export const asRecord = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
export const asText = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
export function parseJson(text: string): Record<string, unknown> | null {
  try { return asRecord(JSON.parse(text)); } catch { return null; }
}

/** One call to a platform. The answer's own words go in the error, never the address or a header. */
export async function call(fetcher: typeof fetch, platform: string, url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetcher(url, init);
  const text = await response.text().catch(() => "");
  const data = parseJson(text) ?? {};
  if (!response.ok) {
    const error = asRecord(data.error);
    const said = asText(data.message) ?? asText(error?.message) ?? asText(data.error) ?? asText(data.error_description) ?? String(response.status);
    throw new ChannelError(`${platform}: ${said}`.slice(0, 200));
  }
  return data;
}
