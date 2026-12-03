import { describe, expect, it } from "vitest";
import { CHANNEL_INFO, channelFieldsError, contactAddress } from "@egg/schema";
import { callerOf } from "../src/channels/call.ts";
import { ownerHelper, OWNER_TOOLS, sessionFor } from "../src/channels/call-session.ts";
import { standardWebhook } from "../src/channels/sign.ts";
import { sipAddress } from "../src/channels/telnyx.ts";
import { callWorld, FIELDS, HOOK, OWNER, ringing, SECRET, signed } from "./call-world.ts";

const NOW = Date.parse("2026-12-03T10:00:00Z");

describe("OpenAI's webhook signature", () => {
  it("takes a call signed with the secret, and no other", async () => {
    const hooked = signed(ringing("live_1", OWNER));
    expect(await standardWebhook(SECRET, hooked.headers, hooked.body, NOW)).toBe(true);
    expect(await standardWebhook(SECRET, hooked.headers, hooked.body.replace("live_1", "live_2"), NOW)).toBe(false);
    expect(await standardWebhook(`whsec_${Buffer.from("another secret").toString("base64")}`, hooked.headers, hooked.body, NOW)).toBe(false);
    expect(await standardWebhook(SECRET, { ...hooked.headers, "webhook-id": "other" }, hooked.body, NOW)).toBe(false);
    expect(await standardWebhook(SECRET, {}, hooked.body, NOW)).toBe(false);
  });

  it("refuses one more than five minutes old, and takes any one of several signatures", async () => {
    const hooked = signed(ringing("live_1", OWNER));
    expect(await standardWebhook(SECRET, hooked.headers, hooked.body, NOW + 6 * 60_000)).toBe(false);
    expect(await standardWebhook(SECRET, hooked.headers, hooked.body, NOW - 6 * 60_000)).toBe(false);
    const two = { ...hooked.headers, "webhook-signature": `v1,AAAA ${hooked.headers["webhook-signature"]}` };
    expect(await standardWebhook(SECRET, two, hooked.body, NOW)).toBe(true);
  });

  it("answers 404 to an unsigned call, and to any call before the channel is connected", async () => {
    const w = callWorld();
    expect(await w.phone.hook("call", signed(ringing("live_1", OWNER)))).toBeNull();
    await w.phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev");
    expect(await w.phone.hook("call", { url: HOOK, headers: {}, body: JSON.stringify(ringing("live_1", OWNER)) })).toBeNull();
    expect(await w.phone.hook("call", signed(ringing("live_1", OWNER), { secret: `whsec_${Buffer.from("guess").toString("base64")}` }))).toBeNull();
    expect(w.http.filter((h) => h.url.includes("openai.com"))).toEqual([]);
  });

  it("answers another event of the project and does nothing with it", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev");
    expect(await w.phone.hook("call", signed({ type: "response.completed", data: { id: "resp_1" } }))).toMatchObject({ status: 200 });
    await w.settle();
    expect(w.http.filter((h) => h.url.includes("openai.com"))).toEqual([]);
  });
});

describe("the caller's number", () => {
  it("is read out of the From header, however it is written", () => {
    const from = (value: string) => callerOf([{ name: "To", value: "sip:+6531234567@x" }, { name: "From", value }]);
    expect(from("sip:+14155550123@sip.example.com")).toBe("+14155550123");
    expect(from('"Theo A" <sip:+6591112222@sip.telnyx.com:5060>;tag=abc')).toBe("+6591112222");
    expect(from("<sips:6591112222@sip.telnyx.com;user=phone>")).toBe("+6591112222");
    expect(from("<tel:+6591112222>")).toBe("+6591112222");
  });

  it("is nobody when it is hidden or not a number", () => {
    expect(callerOf([{ name: "From", value: '"Anonymous" <sip:anonymous@anonymous.invalid>' }])).toBeNull();
    expect(callerOf([{ name: "From", value: "sip:alice@example.com" }])).toBeNull();
    expect(callerOf([{ name: "To", value: "sip:+6531234567@x" }])).toBeNull();
    expect(callerOf(undefined)).toBeNull();
  });
});

describe("what the owner types", () => {
  it("is four things, checked before anything is called", () => {
    expect(CHANNEL_INFO.call.fields.map((f) => f.key)).toEqual(["project", "secret", "telnyx", "number"]);
    expect(channelFieldsError("call", { ...FIELDS })).toBeNull();
    expect(channelFieldsError("call", { ...FIELDS, project: "abc" })).toBe("OpenAI project ID does not look right");
    expect(channelFieldsError("call", { ...FIELDS, secret: "sk-live" })).toBe("OpenAI webhook secret does not look right");
    expect(channelFieldsError("call", { ...FIELDS, number: "6531234567" })).toBe("Telnyx number does not look right");
    expect(channelFieldsError("call", { ...FIELDS, telnyx: "" })).toBe("Telnyx API key is missing");
  });

  it("a contact to ring is a phone number", () => {
    expect(contactAddress("call", "+6598765432")).toEqual({ ok: true, address: "+6598765432" });
    expect(contactAddress("call", "98765432")).toMatchObject({ ok: false });
  });

  it("gives the SIP address for an owner who sets Telnyx up by hand", () => {
    expect(sipAddress("proj_abc123XYZ")).toBe("sip:proj_abc123XYZ@sip.api.openai.com;transport=tls");
  });
});

describe("setting Telnyx up from the API key", () => {
  it("makes the connections, points the number at the project, and keeps what it made sealed", async () => {
    const w = callWorld();
    const state = await w.phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev");
    expect(state).toMatchObject({ channel: "call", bot: FIELDS.number, paired: false });
    const telnyx = w.http.filter((h) => h.url.startsWith("https://api.telnyx.com/"));
    expect(telnyx.every((h) => h.auth === `Bearer ${FIELDS.telnyx}`)).toBe(true);
    expect(telnyx.map((h) => `${h.method} ${h.url.replace("https://api.telnyx.com/v2", "").split("?")[0]}`)).toEqual([
      "GET /phone_numbers", "POST /outbound_voice_profiles", "POST /fqdn_connections", "POST /fqdns", "POST /credential_connections", "PATCH /phone_numbers/pn_1", "PATCH /phone_numbers/pn_1/voice",
    ]);
    expect(decodeURIComponent(telnyx[0]!.url)).toContain("filter[phone_number]=6531234567");
    const [, profile, fqdnConnection, fqdn, credential, assign, voice] = telnyx.map((h) => h.body);
    // Calls out: the number's own country, a few dollars a day, two at once.
    expect(profile).toMatchObject({ whitelisted_destinations: ["SG"], daily_spend_limit_enabled: true, concurrent_call_limit: 2 });
    expect(fqdnConnection).toMatchObject({ transport_protocol: "TLS", encrypted_media: "SRTP", inbound: { ani_number_format: "+E.164" } });
    expect(fqdn).toMatchObject({ fqdn: "sip.api.openai.com", port: 5061, dns_record_type: "a" });
    expect(credential.user_name).toMatch(/^egg[a-z]{3}[A-Za-z0-9]{10}$/);
    expect(credential.password).toHaveLength(32);
    expect(credential).toMatchObject({ encrypted_media: "SRTP", outbound: { outbound_voice_profile_id: profile ? expect.any(String) : "" } });
    expect(assign).toEqual({ connection_id: expect.stringMatching(/^fqdn_connections_/) });
    expect(voice).toEqual({ translated_number: FIELDS.project });
    // Nothing typed or made is in what the app is shown.
    expect(JSON.stringify(state)).not.toContain("whsec_");
    expect(JSON.stringify(state)).not.toContain(credential.password);
    expect(await w.phone.creds("call")).toMatchObject({ user: credential.user_name, pass: credential.password, pn: "pn_1", hook: HOOK });
  });

  it("refuses without an OpenAI key, and a number that is not on the account", async () => {
    const none = callWorld({ key: null });
    await expect(none.phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev")).rejects.toThrow("Add an OpenAI key in Settings first");
    expect(none.http).toEqual([]);
    const w = callWorld();
    await expect(w.phone.connect("call", { ...FIELDS, number: "+6539999999" }, "https://egg.example.workers.dev")).rejects.toThrow("That number is not on this Telnyx account");
    expect(w.http).toHaveLength(1);
  });

  it("leaves nothing half made when Telnyx says no partway, and says why in Telnyx's words", async () => {
    const w = callWorld();
    w.state.fail = "/credential_connections";
    await expect(w.phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev")).rejects.toThrow("Telnyx: That did not work");
    w.state.fail = "";
    const undone = w.http.filter((h) => h.method === "DELETE").map((h) => h.url.replace("https://api.telnyx.com/v2", ""));
    expect(undone).toEqual([expect.stringMatching(/^\/fqdn_connections\//), expect.stringMatching(/^\/outbound_voice_profiles\//)]);
    expect(w.phone.state("call").bot).toBeNull();
  });

  it("undoes it all on Remove", async () => {
    const w = callWorld();
    await w.phone.connect("call", { ...FIELDS }, "https://egg.example.workers.dev");
    w.http.length = 0;
    expect(await w.phone.remove("call")).toBe(true);
    expect(w.http.map((h) => `${h.method} ${h.url.replace("https://api.telnyx.com/v2", "").replace(/(s)_\d+$/, "$1")}`)).toEqual([
      "PATCH /phone_numbers/pn_1/voice", "PATCH /phone_numbers/pn_1", "DELETE /fqdn_connections/fqdn_connections", "DELETE /credential_connections/credential_connections", "DELETE /outbound_voice_profiles/outbound_voice_profiles",
    ]);
    expect(w.phone.state("call").bot).toBeNull();
  });
});

describe("what a call is told", () => {
  it("gives the owner's call three tools and no other", () => {
    expect(OWNER_TOOLS.map((t) => t.name)).toEqual(["ask", "decide", "hang_up"]);
    const session = sessionFor("owner", { model: "gpt-live-1", hatchling: "Pip", owner: "Theo", name: "" });
    expect(session.model).toBe("gpt-live-1");
    expect(session.instructions).toContain("You are Pip");
    expect(session.delegation).toMatchObject({ type: "responses", responses: { model: "gpt-6-luna", instructions: ownerHelper(), parallel_tool_calls: false } });
    // The audio format is negotiated by SIP: the session names none.
    expect(JSON.stringify(session)).not.toContain("format");
  });

  it("gives a call to a contact no tools and nothing to know but its message", () => {
    const session = sessionFor("contact", { model: "gpt-live-1", hatchling: "Pip", owner: "Theo", name: "Ana" });
    expect(session.delegation).toEqual({ type: "client" });
    expect(session.instructions).toContain("Theo's assistant, calling Ana");
    expect(session.instructions).not.toContain("Pip");
  });
});
