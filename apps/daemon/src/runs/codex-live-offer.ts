// A WebRTC offer for asking whether live voice opens, shaped like a browser's (an Opus audio line and a data
// channel). The voice runs on WebRTC, and only WebRTC goes through the ChatGPT sign-in: Codex's websocket kind
// asks for an API key whatever the plan. No connection is ever made with it: the check stops at the answer.
import { randomBytes } from "node:crypto";

const hex = (n: number): string => [...randomBytes(n)].map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
const token = (n: number): string => randomBytes(n).toString("base64url").slice(0, n);

export function liveProbeOffer(): string {
  const ice = [`a=ice-ufrag:${token(8)}`, `a=ice-pwd:${token(24)}`, "a=ice-options:trickle", `a=fingerprint:sha-256 ${hex(32)}`, "a=setup:actpass"];
  return [
    "v=0", `o=- ${BigInt(`0x${randomBytes(7).toString("hex")}`)} 2 IN IP4 127.0.0.1`, "s=-", "t=0 0",
    "a=group:BUNDLE 0 1", "a=extmap-allow-mixed", "a=msid-semantic: WMS",
    "m=audio 9 UDP/TLS/RTP/SAVPF 111", "c=IN IP4 0.0.0.0", "a=rtcp:9 IN IP4 0.0.0.0", ...ice,
    "a=mid:0", "a=sendrecv", "a=msid:- mic", "a=rtcp-mux",
    "a=rtpmap:111 opus/48000/2", "a=rtcp-fb:111 transport-cc", "a=fmtp:111 minptime=10;useinbandfec=1",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0", ...ice,
    "a=mid:1", "a=sctp-port:5000", "a=max-message-size:262144",
  ].join("\r\n") + "\r\n";
}
