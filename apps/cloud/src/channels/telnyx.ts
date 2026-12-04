// Telnyx, set up from an API key so the owner clicks through no portal (developers.telnyx.com/api-reference, checked
// 2026-12-03). Calls in: a SIP connection of type FQDN that sends the number's calls to OpenAI. Calls out: a
// credential connection whose user name and password OpenAI dials with. Design: plan/40-calls.md.
import { asRecord, asText, ChannelError, parseJson } from "./adapter.ts";

const API = "https://api.telnyx.com/v2";
/** Where OpenAI takes SIP calls: TLS on 5061, SRTP. */
export const OPENAI_SIP = { host: "sip.api.openai.com", port: 5061 };
/** Telnyx's own proxy, which OpenAI dials for a call out. TLS is on 5061. */
export const TELNYX_TRUNK = "sips:sip.telnyx.com:5061";
/** Calls out are capped here, on Telnyx's side, whatever Egg does. */
const SPEND_A_DAY = "10.00";

export const sipAddress = (project: string): string => `sip:${project}@${OPENAI_SIP.host};transport=tls`;

/** What was made on the owner's Telnyx account. Kept sealed with what they typed, so Remove can undo it. */
export type TelnyxMade = { pn: string; profile: string; fqdn: string; cred: string; user: string; pass: string };

const LETTERS = "abcdefghijkmnpqrstuvwxyz";
const ALNUM = `${LETTERS}23456789ABCDEFGHJKLMNPQRSTUVWXYZ`;
const pick = (from: string, n: number, random: (n: number) => Uint8Array): string => Array.from(random(n), (b) => from[b % from.length]).join("");

export function telnyx(fetcher: typeof fetch = fetch, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  /** One call. Telnyx's own words go in the error, never the key. */
  async function api(key: string, method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await fetcher(`${API}${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = parseJson(await response.text().catch(() => "")) ?? {};
    if (!response.ok) {
      const first = asRecord((data.errors as unknown[] | undefined)?.[0]);
      const said = response.status === 401 ? "the API key was not accepted" : asText(first?.detail) ?? asText(first?.title) ?? String(response.status);
      throw new ChannelError(`Telnyx: ${said}`.slice(0, 200));
    }
    return data;
  }
  const made = async (key: string, path: string, body: unknown): Promise<string> => {
    const id = asText(asRecord((await api(key, "POST", path, body)).data)?.id);
    if (!id) throw new ChannelError("Telnyx: no id came back");
    return id;
  };

  async function down(key: string, m: Partial<TelnyxMade>): Promise<void> {
    const quiet = (work: Promise<unknown>): Promise<unknown> => work.catch(() => undefined);
    // The number first: a connection that still has a number is not deleted.
    if (m.pn) {
      await quiet(api(key, "PATCH", `/phone_numbers/${encodeURIComponent(m.pn)}/voice`, { translated_number: "" }));
      await quiet(api(key, "PATCH", `/phone_numbers/${encodeURIComponent(m.pn)}`, { connection_id: null }));
    }
    if (m.fqdn) await quiet(api(key, "DELETE", `/fqdn_connections/${encodeURIComponent(m.fqdn)}`));
    if (m.cred) await quiet(api(key, "DELETE", `/credential_connections/${encodeURIComponent(m.cred)}`));
    if (m.profile) await quiet(api(key, "DELETE", `/outbound_voice_profiles/${encodeURIComponent(m.profile)}`));
  }

  return {
    /** Finds the number, makes what calls in and out need, and points the number at OpenAI's project. */
    async up(key: string, number: string, project: string): Promise<TelnyxMade> {
      const found = await api(key, "GET", `/phone_numbers?${encodeURIComponent("filter[phone_number]")}=${number.replace(/\D/g, "")}`);
      const row = (Array.isArray(found.data) ? found.data : []).map(asRecord).find((n) => n?.phone_number === number);
      const pn = asText(row?.id);
      if (!pn) throw new ChannelError("That number is not on this Telnyx account");
      const country = asText(row?.country_iso_alpha2)?.toUpperCase();
      const m: Partial<TelnyxMade> = {};
      try {
        // Calls out reach the number's own country only, a few dollars a day at most, two at once.
        m.profile = await made(key, "/outbound_voice_profiles", {
          name: "Opal calls", traffic_type: "conversational", service_plan: "global", concurrent_call_limit: 2,
          ...(country ? { whitelisted_destinations: [country] } : {}), daily_spend_limit: SPEND_A_DAY, daily_spend_limit_enabled: true,
        });
        m.fqdn = await made(key, "/fqdn_connections", { connection_name: "Opal to GPT-Live", transport_protocol: "TLS", encrypted_media: "SRTP", inbound: { ani_number_format: "+E.164", codecs: ["OPUS", "G711U", "G711A"] } });
        await api(key, "POST", "/fqdns", { connection_id: m.fqdn, fqdn: OPENAI_SIP.host, port: OPENAI_SIP.port, dns_record_type: "a" });
        // The name starts with letters: Telnyx wants one among its first five characters.
        m.user = `egg${pick(LETTERS, 3, random)}${pick(ALNUM, 10, random)}`;
        m.pass = pick(ALNUM, 32, random);
        m.cred = await made(key, "/credential_connections", { connection_name: "Opal from GPT-Live", user_name: m.user, password: m.pass, encrypted_media: "SRTP", outbound: { outbound_voice_profile_id: m.profile } });
        await api(key, "PATCH", `/phone_numbers/${encodeURIComponent(pn)}`, { connection_id: m.fqdn });
        m.pn = pn;
        await api(key, "PATCH", `/phone_numbers/${encodeURIComponent(pn)}/voice`, { translated_number: project });
      } catch (cause) {
        // Nothing half made is left on the owner's account.
        await down(key, m);
        throw cause;
      }
      return m as TelnyxMade;
    },
    down,
  };
}
