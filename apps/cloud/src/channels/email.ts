// Email, through Cloudflare's own mail (developers.cloudflare.com/email-service, checked 2026-11-26). A mail to the
// hatchling's address is routed to this worker by the owner's domain, and reaches `readMail` below, not the channel's
// address. Replies leave by the worker's mail binding, in the same thread. A mail has no buttons.
import PostalMime from "postal-mime";
import { ChannelError, type Adapter, type Incoming, type Ref } from "./adapter.ts";

/** The binding as Cloudflare gives it. Absent until the worker is deployed with it. */
export type Mailer = { send(mail: { to: string; from: { email: string; name: string }; subject: string; text: string; headers?: Record<string, string> }): Promise<unknown> };

const QUOTED = [/^On .{0,200}wrote:\s*$/m, /^Le .{0,200}a écrit\s*:\s*$/m, /^-{2,}\s*Original Message\s*-{2,}/im, /^_{10,}\s*$/m, /^>/m, /^-- $/m];

/** The words the sender wrote now: what they are answering, quoted below, is left out. */
export function newWords(body: string): string {
  let text = body.replace(/\r\n/g, "\n");
  for (const mark of QUOTED) {
    const at = text.search(mark);
    if (at >= 0) text = text.slice(0, at);
  }
  return text.trim();
}

/**
 * A raw mail as Egg's own shape, or null when it is not to be trusted or not from a person. Cloudflare checks the
 * sender before the worker runs and writes the result in the first header of that name: only a pass is taken, since
 * a sender's address is otherwise anyone's to write.
 */
export async function readMail(raw: ReadableStream | ArrayBuffer | string): Promise<Incoming | null> {
  const mail = await PostalMime.parse(raw).catch(() => null);
  if (!mail) return null;
  const header = (key: string): string => mail.headers.find((h) => h.key === key)?.value ?? "";
  const checked = header("authentication-results");
  if (!/^\s*mx\.cloudflare\.net\s*;/i.test(checked) || !/\bdmarc=pass\b/i.test(checked)) return null;
  const chat = mail.from?.address?.trim().toLowerCase();
  // A machine's mail is never answered: two of them would write to each other for ever.
  const auto = header("auto-submitted");
  if (!chat || (auto && !/^no$/i.test(auto.trim())) || /bulk|junk|list/i.test(header("precedence"))) return null;
  const subject = (mail.subject ?? "").trim();
  const id = mail.messageId?.trim() || `${chat}:${mail.date ?? ""}:${subject}`;
  const first = /^(re|fwd?|tr|aw)\s*:/i.test(subject) ? "" : subject;
  const text = [first, newWords(mail.text ?? "")].filter(Boolean).join("\n").trim();
  const ref: Ref = { subject: subject.slice(0, 200), ...(mail.messageId ? { id: mail.messageId, refs: `${header("references")} ${mail.messageId}`.trim().slice(-1800) } : {}) };
  return text ? { kind: "text", id, chat, text: text.slice(0, 8000), ref,...(mail.date?{at:mail.date}:{}) } : { kind: "other", id, chat };
}

export function email(mailer: Mailer | undefined): Adapter {
  return {
    buttons: false,
    buttonBytes: 0,
    async connect(fields) {
      if (!mailer) throw new ChannelError("Deploy the cloud again first");
      const address = fields.address!.toLowerCase();
      return { bot: address, creds: { address }, shown: { address } };
    },
    // Mail does not come to the channel's address.
    receive: async () => null,
    async send(creds, to, text) {
      if (!mailer) throw new ChannelError("Email: the worker has no mail binding");
      // An answer in a thread says so. A first message, to someone the owner added, keeps its own subject.
      const subject = !to.ref.subject ? "Opal" : !to.ref.id || /^re\s*:/i.test(to.ref.subject) ? to.ref.subject : `Re: ${to.ref.subject}`;
      await mailer.send({
        to: to.chat, from: { email: creds.address ?? "", name: "Opal" }, subject, text,
        ...(to.ref.id ? { headers: { "In-Reply-To": to.ref.id, References: to.ref.refs ?? to.ref.id } } : {}),
      });
    },
    link: (_bot, shown, code) => (shown.address ? `mailto:${shown.address}?subject=${code}` : null),
  };
}
