// When live voice cannot open (plan/07-stage-voice-canvas.md, "When live voice cannot open"): with no OpenAI key,
// or a key OpenAI will not open a session for (refused, no credit, no access, limited), the voice on this Mac
// listens instead. The owner's choice stays as it is; live is tried again once the voice settings change.

export const LIVE_NEEDS_KEY = "On this Mac. Live needs an OpenAI key.";

let refused = false;

/** GPT-Live said no for the key or the account: the daemon's words name OpenAI. Not the microphone, not the network. */
export const refusedLive = (e: Error): boolean => e.name !== "NotAllowedError" && /\bOpenAI\b/.test(e.message);

/** Live was refused this time: what to say, or null when the failure is another kind. */
export function refuse(e: Error): string | null {
  if (!refusedLive(e)) return null;
  refused = true;
  return `${e.message.replace(/\s*$/, "").replace(/([^.])$/, "$1.")} On this Mac instead.`;
}

/** Live was refused since the voice settings last changed: go straight to this Mac. */
export const liveRefused = (): boolean => refused;
export const forgetRefusal = (): void => { refused = false; };
