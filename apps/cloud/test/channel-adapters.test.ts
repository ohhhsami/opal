import { describe, expect, it } from "vitest";
import { channelFieldsError, type Approval } from "@egg/schema";
import { email, newWords, readMail, type Mailer } from "../src/channels/email.ts";
import { googleChat, parseGoogleChat } from "../src/channels/google-chat.ts";
import { line } from "../src/channels/line.ts";
import { base64, base64url, forgetKeys, hex, hmac, signJwt, verifyJwt } from "../src/channels/sign.ts";
import { slack } from "../src/channels/slack.ts";
import { sms, twilioSignature } from "../src/channels/sms.ts";
import { teams } from "../src/channels/teams.ts";
import { NOW, ORIGIN, platform, world } from "./world.ts";

const now = () => NOW;
const card = { id: "ap_abc12345", action: "sign in to example.com", detail: "to read prices" } as unknown as Approval;

/** A key pair standing in for a platform's, with the public half where the platform would publish it. */
async function signer(kid = "k1") {
  const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid };
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${base64(der)}\n-----END PRIVATE KEY-----\n`;
  return { jwks: { keys: [jwk] }, pem, sign: (claims: Record<string, unknown>) => signJwt(pem, { exp: NOW / 1000 + 600, ...claims }, kid) };
}

describe("signatures", () => {
  it("makes the keyed hash a platform would", async () => {
    // RFC 4231, test case 2.
    expect(hex(await hmac("SHA-256", "Jefe", "what do ya want for nothing?"))).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    expect(base64url(new Uint8Array([251, 255]))).toBe("-_8");
  });

  it("takes a token only from the right issuer, for the right audience, signed by a published key, in time", async () => {
    forgetKeys();
    const s = await signer();
    const fetcher = (async () => Response.json(s.jwks)) as unknown as typeof fetch;
    const want = { jwks: "https://keys.test/a", issuers: ["https://issuer.test"], audience: "me" };
    expect(await verifyJwt(await s.sign({ iss: "https://issuer.test", aud: "me", x: 1 }), want, fetcher, NOW)).toMatchObject({ x: 1 });
    expect(await verifyJwt(await s.sign({ iss: "https://other.test", aud: "me" }), want, fetcher, NOW)).toBeNull();
    expect(await verifyJwt(await s.sign({ iss: "https://issuer.test", aud: "you" }), want, fetcher, NOW)).toBeNull();
    expect(await verifyJwt(await s.sign({ iss: "https://issuer.test", aud: "me", exp: NOW / 1000 - 3600 }), want, fetcher, NOW)).toBeNull();
    const other = await signer();
    expect(await verifyJwt(await other.sign({ iss: "https://issuer.test", aud: "me" }), want, fetcher, NOW)).toBeNull();
    expect(await verifyJwt("a.b", want, fetcher, NOW)).toBeNull();
  });
});

describe("what the owner types", () => {
  it("is checked field by field, and trimmed", () => {
    expect(channelFieldsError("slack", { token: "xoxb-1234567890-abcdefghijkl", secret: "0123456789abcdef0123456789abcdef" })).toBeNull();
    expect(channelFieldsError("slack", { token: "xoxp-1234567890-abcdefghijkl", secret: "0123456789abcdef0123456789abcdef" })).toBe("Bot token does not look right");
    expect(channelFieldsError("slack", { token: "xoxb-1234567890-abcdefghijkl" })).toBe("Signing secret is missing");
    const guid = "c9e8c047-0000-4000-8000-000000000001";
    expect(channelFieldsError("teams", { app: guid, tenant: guid, secret: guid })).toBe("That is the secret's ID. Paste its value");
    const fields = { sid: ` AC${"a".repeat(32)} `, token: "t".repeat(32), number: "+15550100", extra: "x" };
    expect(channelFieldsError("sms", fields)).toBeNull();
    expect(fields).toEqual({ sid: `AC${"a".repeat(32)}`, token: "t".repeat(32), number: "+15550100" });
  });
});

describe("slack", () => {
  const SECRET = "0123456789abcdef0123456789abcdef";
  const stamp = String(NOW / 1000);
  const signed = async (body: string, type = "application/json", at = stamp) => ({ "content-type": type, "x-slack-request-timestamp": at, "x-slack-signature": `v0=${hex(await hmac("SHA-256", SECRET, `v0:${at}:${body}`))}` });
  const dm = (id: string, text: string, extra: Record<string, unknown> = {}) => JSON.stringify({ type: "event_callback", event_id: id, event: { type: "message", channel_type: "im", channel: "D1", user: "U7", text, ...extra } });
  const setup = async () => {
    const p = platform((url) => (url.endsWith("auth.test") ? { ok: true, team: "Supplier A", team_id: "T1", user_id: "U0BOT" } : { ok: true }));
    const w = world("slack", slack(p.fetcher, now));
    await w.phone.connect("slack", { token: "xoxb-1", secret: SECRET }, ORIGIN);
    return { ...w, ...p };
  };

  it("answers Slack's check of the address before a secret is known, and nothing else", async () => {
    const w = world("slack", slack(platform().fetcher, now));
    const challenge = JSON.stringify({ type: "url_verification", challenge: "abc123" });
    expect(await w.hook({ "content-type": "application/json" }, challenge)).toEqual({ status: 200, body: "abc123", type: "text/plain" });
    expect(await w.hook(await signed(dm("Ev1", "hello")), dm("Ev1", "hello"))).toBeNull();
  });

  it("pairs by the code in a direct message, and passes the owner's words on once", async () => {
    const w = await setup();
    const state = w.phone.pair("slack")!;
    expect(state).toMatchObject({ bot: "Supplier A", link: "slack://user?team=T1&id=U0BOT" });
    await w.hook(await signed(dm("Ev1", state.code!)), dm("Ev1", state.code!));
    expect(w.sent.at(-1)).toMatchObject({ url: "https://slack.com/api/chat.postMessage", json: { channel: "U7", text: "Paired. Say anything." } });
    expect(w.sent.at(-1)!.headers.authorization).toBe("Bearer xoxb-1");
    for (let i = 0; i < 2; i++) await w.hook(await signed(dm("Ev2", "what is open?")), dm("Ev2", "what is open?"));
    expect(w.chats).toEqual(["h_first/slack: what is open?"]);
  });

  it("refuses a wrong signature and an old call, and ignores its own messages and channels", async () => {
    const w = await setup();
    const body = dm("Ev1", "hello");
    expect(await w.hook({ ...(await signed(body)), "x-slack-signature": "v0=00" }, body)).toBeNull();
    const old = String(NOW / 1000 - 3600);
    expect(await w.hook(await signed(body, "application/json", old), body)).toBeNull();
    const code = w.phone.pair("slack")!.code!;
    const own = dm("Ev3", code, { bot_id: "B1" });
    await w.hook(await signed(own), own);
    const room = JSON.stringify({ type: "event_callback", event_id: "Ev4", event: { type: "message", channel_type: "channel", user: "U7", text: code } });
    await w.hook(await signed(room), room);
    expect(w.phone.state("slack").paired).toBe(false);
  });

  it("sends an approval as three buttons and puts the answer where they were", async () => {
    const w = await setup();
    const code = w.phone.pair("slack")!.code!;
    await w.hook(await signed(dm("Ev1", code)), dm("Ev1", code));
    await w.phone.approval("slack", "h_prices", "Pip", card);
    const values = w.sent.at(-1)!.json.blocks[1].elements.map((e: any) => [e.text.text, e.value]);
    expect(values).toEqual([["Once", "ap|h_prices|ap_abc12345|o"], ["Always", "ap|h_prices|ap_abc12345|a"], ["Deny", "ap|h_prices|ap_abc12345|d"]]);
    const press = `payload=${encodeURIComponent(JSON.stringify({ type: "block_actions", user: { id: "U7" }, response_url: "https://hooks.slack.com/actions/T1/1/x", actions: [{ action_ts: "1.2", value: "ap|h_prices|ap_abc12345|d" }] }))}`;
    await w.hook(await signed(press, "application/x-www-form-urlencoded"), press);
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/deny"]);
    expect(w.sent.at(-1)).toMatchObject({ url: "https://hooks.slack.com/actions/T1/1/x", json: { replace_original: true, text: "sign in to example.com: denied" } });
  });
});

describe("line", () => {
  const creds = { id: "1234567890", secret: "0123456789abcdef0123456789abcdef" };
  const event = (id: string, extra: Record<string, unknown>, at = NOW) => JSON.stringify({ destination: "Ubot", events: [{ webhookEventId: id, mode: "active", timestamp: at, replyToken: `r_${id}`, source: { type: "user", userId: "U7" }, ...extra }] });
  const signed = async (body: string) => ({ "x-line-signature": base64(await hmac("SHA-256", creds.secret, body)) });
  const setup = async (active = true) => {
    const p = platform((url, sent) => (url.endsWith("/oauth2/v3/token") ? { access_token: "short" } : url.endsWith("/bot/info") ? { displayName: "Egg", basicId: "@216abc" } : url.endsWith("/webhook/endpoint") && sent.method === "GET" ? { active } : {}));
    const w = world("line", line(p.fetcher, now));
    return { ...w, ...p };
  };

  it("makes a short token from the id and secret, points LINE here, and says when the webhook is off", async () => {
    const w = await setup();
    expect(await w.phone.connect("line", creds, ORIGIN)).toMatchObject({ bot: "Egg" });
    expect(w.sent[0]!.body).toBe("grant_type=client_credentials&client_id=1234567890&client_secret=0123456789abcdef0123456789abcdef");
    expect(w.sent.find((s) => s.method === "PUT")).toMatchObject({ json: { endpoint: `${ORIGIN}/channel/line` }, headers: { authorization: "Bearer short" } });
    // One token serves every call made within its life.
    expect(w.sent.filter((s) => s.url.endsWith("/oauth2/v3/token"))).toHaveLength(1);
    expect(w.phone.pair("line")!.link).toBe("https://line.me/R/ti/p/%40216abc");
    const off = await setup(false);
    await expect(off.phone.connect("line", creds, ORIGIN)).rejects.toThrow("Turn on Use webhook");
  });

  it("answers with the free reply while it is fresh, and pushes after", async () => {
    const w = await setup();
    await w.phone.connect("line", creds, ORIGIN);
    const code = w.phone.pair("line")!.code!;
    const body = event("e1", { type: "message", message: { type: "text", text: code } });
    expect(await w.hook({ "x-line-signature": "nope" }, body)).toBeNull();
    await w.hook(await signed(body), body);
    expect(w.sent.at(-1)).toMatchObject({ url: "https://api.line.me/v2/bot/message/reply", json: { replyToken: "r_e1", messages: [{ type: "text", text: "Paired. Say anything." }] } });
    const late = event("e2", { type: "message", message: { type: "text", text: "what is open?" } }, NOW - 5 * 60_000);
    await w.hook(await signed(late), late);
    expect(w.chats).toEqual(["h_first/line: what is open?"]);
    await w.phone.say("line", "Two orders.");
    expect(w.sent.at(-1)).toMatchObject({ url: "https://api.line.me/v2/bot/message/push", json: { to: "U7", messages: [{ type: "text", text: "Two orders." }] } });
  });

  it("takes a pressed button, and only from one person's own chat", async () => {
    const w = await setup();
    await w.phone.connect("line", creds, ORIGIN);
    const code = w.phone.pair("line")!.code!;
    const group = JSON.stringify({ events: [{ webhookEventId: "g1", type: "message", source: { type: "group", groupId: "G1", userId: "U7" }, message: { type: "text", text: code } }] });
    await w.hook(await signed(group), group);
    expect(w.phone.state("line").paired).toBe(false);
    const body = event("e1", { type: "message", message: { type: "text", text: code } });
    await w.hook(await signed(body), body);
    await w.phone.approval("line", "h_prices", "Pip", card);
    expect(w.sent.at(-1)!.json.messages[0].template.actions.map((a: any) => a.data)).toEqual(["ap|h_prices|ap_abc12345|o", "ap|h_prices|ap_abc12345|a", "ap|h_prices|ap_abc12345|d"]);
    const press = event("e3", { type: "postback", postback: { data: "ap|h_prices|ap_abc12345|o" } });
    await w.hook(await signed(press), press);
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/once"]);
  });
});

describe("teams", () => {
  const APP = "c9e8c047-0000-4000-8000-000000000001";
  const TENANT = "72f988bf-0000-4000-8000-000000000002";
  const URL_ = "https://smba.trafficmanager.net/amer/";
  const activity = (id: string, extra: Record<string, unknown>) => JSON.stringify({ type: "message", id, serviceUrl: URL_, channelId: "msteams", from: { id: "29:x", aadObjectId: "owner-1" }, conversation: { conversationType: "personal", id: "a:conv" }, recipient: { id: `28:${APP}` }, ...extra });
  const setup = async () => {
    forgetKeys();
    const s = await signer();
    const p = platform((url) => (url.includes("botframework.com/v1/.well-known/keys") ? s.jwks : url.includes("login.microsoftonline.com") ? { access_token: "bot-token" } : { id: "1" }));
    const w = world("teams", teams(p.fetcher, now));
    await w.phone.connect("teams", { app: APP, tenant: TENANT, secret: "s3cret-value" }, ORIGIN);
    const bearer = async (claims: Record<string, unknown> = {}) => ({ authorization: `Bearer ${await s.sign({ iss: "https://api.botframework.com", aud: APP, serviceurl: URL_, ...claims })}` });
    return { ...w, ...p, bearer };
  };

  it("proves the three values by asking for a token", async () => {
    const w = await setup();
    expect(w.sent[0]).toMatchObject({ url: `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, method: "POST" });
    expect(w.sent[0]!.body).toContain("scope=https%3A%2F%2Fapi.botframework.com%2F.default");
    expect(w.phone.pair("teams")!.link).toMatch(new RegExp(`^https://teams\\.microsoft\\.com/l/chat/0/0\\?users=28:${APP}&message=[A-Z2-9]{6}$`));
  });

  it("takes a personal chat signed by Microsoft for this app, and answers at the address it named", async () => {
    const w = await setup();
    const code = w.phone.pair("teams")!.code!;
    const body = activity("1", { text: code });
    expect(await w.hook({}, body)).toBeNull();
    expect(await w.hook(await w.bearer({ aud: "another-app" }), body)).toBeNull();
    // A token for one service address does not carry an activity that names another.
    const elsewhere = activity("9", { text: code, serviceUrl: "https://evil.test/" });
    await w.hook(await w.bearer(), elsewhere);
    expect(w.phone.state("teams").paired).toBe(false);
    await w.hook(await w.bearer(), body);
    expect(w.sent.at(-1)).toMatchObject({ url: "https://smba.trafficmanager.net/amer/v3/conversations/a%3Aconv/activities", json: { type: "message", text: "Paired. Say anything." }, headers: { authorization: "Bearer bot-token" } });
    const team = activity("2", { text: "hello", conversation: { conversationType: "channel", id: "19:x" } });
    await w.hook(await w.bearer(), team);
    expect(w.chats).toEqual([]);
  });

  it("answers a pressed button at once and replaces the card", async () => {
    const w = await setup();
    const code = w.phone.pair("teams")!.code!;
    await w.hook(await w.bearer(), activity("1", { text: code }));
    await w.phone.approval("teams", "h_prices", "Pip", card);
    expect(w.sent.at(-1)!.json.attachments[0].content.actions.map((a: any) => [a.type, a.title, a.data.d])).toEqual([["Action.Execute", "Once", "ap|h_prices|ap_abc12345|o"], ["Action.Execute", "Always", "ap|h_prices|ap_abc12345|a"], ["Action.Execute", "Deny", "ap|h_prices|ap_abc12345|d"]]);
    const press = activity("3", { type: "invoke", name: "adaptiveCard/action", replyToId: "card-1", value: { action: { verb: "egg", data: { d: "ap|h_prices|ap_abc12345|a" } } } });
    const answer = await w.hook(await w.bearer(), press);
    expect(JSON.parse(answer!.body)).toMatchObject({ statusCode: 200, type: "application/vnd.microsoft.activity.message" });
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/always"]);
    expect(w.sent.at(-1)).toMatchObject({ method: "PUT", url: "https://smba.trafficmanager.net/amer/v3/conversations/a%3Aconv/activities/card-1", json: { text: "sign in to example.com: always allowed" } });
  });
});

describe("google chat", () => {
  const space = { name: "spaces/AAA", spaceType: "DIRECT_MESSAGE", singleUserBotDm: true };
  const user = { name: "users/123", type: "HUMAN" };
  const classic = (id: string, text: string) => JSON.stringify({ type: "MESSAGE", eventTime: "t", user, space, message: { name: `spaces/AAA/messages/${id}`, text } });
  const addon = (id: string, text: string) => JSON.stringify({ chat: { user, eventTime: "t", messagePayload: { space, message: { name: `spaces/AAA/messages/${id}`, text } } } });
  const setup = async () => {
    forgetKeys();
    const google = await signer();
    const account = await signer();
    const p = platform((url) => (url.includes("oauth2/v3/certs") ? google.jwks : url.includes("oauth2.googleapis.com/token") ? { access_token: "app-token" } : {}));
    const w = world("google-chat", googleChat(p.fetcher, now));
    const key = JSON.stringify({ type: "service_account", client_email: "egg@my-project.iam.gserviceaccount.com", private_key: account.pem });
    const bearer = async (claims: Record<string, unknown> = {}) => ({ authorization: `Bearer ${await google.sign({ iss: "https://accounts.google.com", aud: w.hookUrl, email: "chat@system.gserviceaccount.com", email_verified: true, ...claims })}` });
    return { ...w, ...p, key, bearer };
  };

  it("reads both shapes of event, and only a direct message", () => {
    expect(parseGoogleChat(classic("m1", " hi "))).toEqual([{ kind: "text", id: "spaces/AAA/messages/m1", chat: "users/123", text: "hi", ref: { space: "spaces/AAA" } }]);
    expect(parseGoogleChat(addon("m1", "hi"))).toEqual([{ kind: "text", id: "spaces/AAA/messages/m1", chat: "users/123", text: "hi", ref: { space: "spaces/AAA", addon: "1" } }]);
    expect(parseGoogleChat(JSON.stringify({ type: "MESSAGE", user, space: { name: "spaces/BBB", spaceType: "SPACE" }, message: { name: "spaces/BBB/messages/m", text: "hi" } }))).toEqual([]);
    expect(parseGoogleChat(JSON.stringify({ type: "ADDED_TO_SPACE", user, space }))).toEqual([]);
  });

  it("refuses a key file that is not one", async () => {
    const w = await setup();
    await expect(w.phone.connect("google-chat", { key: `{"private_key": "x"}` }, ORIGIN)).rejects.toThrow("not a service account key");
  });

  it("takes a call Google signed for this address, and answers through the Chat API as the app", async () => {
    const w = await setup();
    expect(await w.phone.connect("google-chat", { key: w.key }, ORIGIN)).toMatchObject({ bot: "my-project" });
    const code = w.phone.pair("google-chat")!.code!;
    expect(await w.hook(await w.bearer({ aud: "https://someone.else/hook" }), classic("m1", code))).toBeNull();
    expect(await w.hook(await w.bearer({ email: "someone@example.com" }), classic("m1", code))).toBeNull();
    expect(await w.hook(await w.bearer(), classic("m1", code))).toEqual({ status: 200, body: "{}", type: "application/json" });
    expect(w.sent.at(-1)).toMatchObject({ url: "https://chat.googleapis.com/v1/spaces/AAA/messages", json: { text: "Paired. Say anything." }, headers: { authorization: "Bearer app-token" } });
  });

  it("names its own address on an add-on's buttons, and clears them when one is pressed", async () => {
    const w = await setup();
    await w.phone.connect("google-chat", { key: w.key }, ORIGIN);
    const addonBearer = () => w.bearer({ email: "service-42@gcp-sa-gsuiteaddons.iam.gserviceaccount.com" });
    await w.hook(await addonBearer(), addon("m1", w.phone.pair("google-chat")!.code!));
    await w.phone.approval("google-chat", "h_prices", "Pip", card);
    const button = w.sent.at(-1)!.json.cardsV2[0].card.sections[0].widgets[1].buttonList.buttons[2];
    expect(button).toEqual({ text: "Deny", onClick: { action: { function: w.hookUrl, parameters: [{ key: "d", value: "ap|h_prices|ap_abc12345|d" }] } } });
    const press = JSON.stringify({ commonEventObject: { parameters: { d: "ap|h_prices|ap_abc12345|d" } }, chat: { user, eventTime: "t2", buttonClickedPayload: { space, message: { name: "spaces/AAA/messages/card1" } } } });
    await w.hook(await addonBearer(), press);
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/deny"]);
    expect(w.sent.at(-1)).toMatchObject({ method: "PATCH", url: "https://chat.googleapis.com/v1/spaces/AAA/messages/card1?updateMask=text,cardsV2", json: { text: "sign in to example.com: denied", cardsV2: [] } });
  });
});

describe("sms", () => {
  const creds = { sid: `AC${"a".repeat(32)}`, token: "t".repeat(32), number: "+15550100" };
  const text = (id: string, body: string, extra: Record<string, string> = {}) => new URLSearchParams({ MessageSid: id, AccountSid: creds.sid, From: "+15550177", To: creds.number, Body: body, NumMedia: "0", ...extra });
  const setup = async () => {
    const p = platform((url) => (url.includes("IncomingPhoneNumbers.json") ? { incoming_phone_numbers: [{ sid: "PN1", capabilities: { sms: true } }] } : {}));
    const w = world("sms", sms(p.fetcher));
    const send = async (form: URLSearchParams, token = creds.token) => w.hook({ "x-twilio-signature": await twilioSignature(token, w.hookUrl, form) }, form.toString());
    return { ...w, ...p, send };
  };

  it("signs as Twilio's own page shows", async () => {
    // The worked example in Twilio's security guide.
    const form = new URLSearchParams({ CallSid: "CA1234567890ABCDE", Caller: "+14158675310", Digits: "1234", From: "+14158675310", To: "+18005551212" });
    expect(await twilioSignature("12345", "https://example.com/myapp.php?foo=1&bar=2", form)).toBe("L/OH5YylLD5NRKLltdqwSvS0BnU=");
  });

  it("points the number's texts here, pairs, and answers Twilio with nothing to send", async () => {
    const w = await setup();
    await w.phone.connect("sms", creds, ORIGIN);
    expect(w.sent[0]!.headers.authorization).toBe(`Basic ${btoa(`${creds.sid}:${creds.token}`)}`);
    expect(w.sent[1]).toMatchObject({ url: `https://api.twilio.com/2010-04-01/Accounts/${creds.sid}/IncomingPhoneNumbers/PN1.json`, body: `SmsUrl=${encodeURIComponent(w.hookUrl)}&SmsMethod=POST` });
    const state = w.phone.pair("sms")!;
    expect(state.link).toBe(`sms:+15550100?&body=${state.code}`);
    expect(await w.send(text("SM1", state.code!), "wrong-token")).toBeNull();
    expect(await w.send(text("SM1", state.code!))).toEqual({ status: 200, body: "<Response/>", type: "text/xml" });
    expect(w.sent.at(-1)!.body).toBe("To=%2B15550177&From=%2B15550100&Body=Paired.+Say+anything.");
    await w.send(text("SM2", "STOP", { OptOutType: "STOP" }));
    expect(w.chats).toEqual([]);
  });

  it("asks for an approval by number, since a text has no buttons", async () => {
    const w = await setup();
    await w.phone.connect("sms", creds, ORIGIN);
    await w.send(text("SM1", w.phone.pair("sms")!.code!));
    await w.phone.approval("sms", "h_prices", "Pip", card);
    expect(new URLSearchParams(w.sent.at(-1)!.body).get("Body")).toBe("Pip asks: sign in to example.com\nto read prices\nReply 1 for once, 2 for always, 3 to deny.");
    await w.send(text("SM2", "2"));
    expect(w.decisions).toEqual(["h_prices/ap_abc12345/always"]);
    expect(new URLSearchParams(w.sent.at(-1)!.body).get("Body")).toBe("sign in to example.com: always allowed");
    // With nothing asked, a number is only a message.
    await w.send(text("SM3", "2"));
    expect(w.chats).toEqual(["h_first/sms: 2"]);
  });
});

describe("email", () => {
  const mail = (headers: string[], body: string) => [...headers, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", body].join("\r\n");
  const PASS = "Authentication-Results: mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass";
  const base = ["From: Theo <Owner@Example.org>", "To: egg@example.com", "Message-ID: <m1@example.org>"];

  it("keeps the new words and drops what is quoted under them", () => {
    expect(newWords("Yes, do it.\r\n\r\nOn Thu, 26 Nov 2026 at 10:00, Egg <egg@example.com> wrote:\r\n> Shall I?\r\n")).toBe("Yes, do it.");
    expect(newWords("Fine\n\n> old\n> older")).toBe("Fine");
    expect(newWords("Thanks\n-- \nTheo")).toBe("Thanks");
  });

  it("takes a mail only when Cloudflare says the sender is who it claims, and never a machine's", async () => {
    expect(await readMail(mail([PASS, ...base, "Subject: Orders"], "What is open?"))).toEqual({ kind: "text", id: "<m1@example.org>", chat: "owner@example.org", text: "Orders\nWhat is open?", ref: { subject: "Orders", id: "<m1@example.org>", refs: "<m1@example.org>" } });
    expect(await readMail(mail([...base, "Subject: Orders"], "What is open?"))).toBeNull();
    expect(await readMail(mail(["Authentication-Results: mx.cloudflare.net; spf=pass; dkim=none; dmarc=fail", ...base], "hi"))).toBeNull();
    // A header the sender wrote themselves, under Cloudflare's own, does not count.
    expect(await readMail(mail(["Authentication-Results: mx.cloudflare.net; dmarc=none", "Authentication-Results: mx.cloudflare.net; dmarc=pass", ...base], "hi"))).toBeNull();
    expect(await readMail(mail([PASS, ...base, "Auto-Submitted: auto-replied"], "Out of office"))).toBeNull();
    const reply = await readMail(mail([PASS, ...base, "Subject: Re: Orders", "References: <a@x> <b@x>"], "Yes\r\n\r\n> Shall I?"));
    expect(reply).toMatchObject({ text: "Yes", ref: { subject: "Re: Orders", refs: "<a@x> <b@x> <m1@example.org>" } });
  });

  it("pairs by a mail whose subject is the code, and answers in the same thread", async () => {
    const out: Parameters<Mailer["send"]>[0][] = [];
    const w = world("email", email({ send: async (m) => void out.push(m) }));
    await w.phone.connect("email", { address: "Egg@Example.com" }, ORIGIN);
    const state = w.phone.pair("email")!;
    expect(state).toMatchObject({ bot: "egg@example.com", link: `mailto:egg@example.com?subject=${state.code}` });
    await w.phone.event("email", (await readMail(mail([PASS, ...base, `Subject: ${state.code}`], "Sent from my phone")))!);
    expect(out).toEqual([{ to: "owner@example.org", from: { email: "egg@example.com", name: "Egg" }, subject: `Re: ${state.code}`, text: "Paired. Say anything.", headers: { "In-Reply-To": "<m1@example.org>", References: "<m1@example.org>" } }]);
    await w.phone.event("email", (await readMail(mail([PASS, "From: someone@else.org", "Message-ID: <m2@else.org>", "Subject: hello"], "hi")))!);
    expect(w.chats).toEqual([]);
    // Mail never comes to the channel's address.
    expect(await w.hook({}, "anything")).toBeNull();
  });

  it("cannot be connected before the worker has its mail binding", async () => {
    const w = world("email", email(undefined));
    await expect(w.phone.connect("email", { address: "egg@example.com" }, ORIGIN)).rejects.toThrow("Deploy the cloud again first");
  });
});

describe("a channel connected before there were several", () => {
  it("still opens: the sealed value was the bare token, with the secret beside it", async () => {
    const { telegram } = await import("../src/channels/telegram.ts");
    const p = platform(() => ({ ok: true, result: true }));
    const w = world("telegram", telegram(p.fetcher));
    w.sql.exec(`INSERT INTO channels (channel, bot, secret, iv, ct, chat, at) VALUES ('telegram', 'old_bot', 'sec', 'channel:telegram', '123456:AAtoken', '7', 'x')`);
    expect(await w.hook({ "x-telegram-bot-api-secret-token": "sec" }, JSON.stringify({ update_id: 1, message: { message_id: 1, chat: { id: 7, type: "private" }, text: "hello" } }))).not.toBeNull();
    expect(w.chats).toEqual(["h_first/telegram: hello"]);
    expect(await w.hook({ "x-telegram-bot-api-secret-token": "other" }, "{}")).toBeNull();
  });
});
