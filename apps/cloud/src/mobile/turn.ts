// ICE servers for a phone and its Mac: Cloudflare Realtime TURN when the worker has a TURN key, Cloudflare's STUN
// alone when it does not (the room relay carries the rest). plan/57-phone-app.md, "WebRTC and TURN".
import type { IceServer } from "@egg/schema/mobile";

export type TurnEnv = { TURN_KEY_ID?: string; TURN_KEY_API_TOKEN?: string };

export const STUN: IceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];
/** Longer than a session is likely to last. A longer one asks again and sets them anew. */
export const TURN_TTL_S = 3600;

export async function iceServers(env: TurnEnv, ask: typeof fetch = fetch): Promise<IceServer[]> {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return STUN;
  try {
    const res = await ask(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl: TURN_TTL_S }),
    });
    if (!res.ok) return STUN;
    const body = await res.json() as { iceServers?: IceServer[] };
    return Array.isArray(body.iceServers) && body.iceServers.length ? body.iceServers : STUN;
  } catch { return STUN; }
}
