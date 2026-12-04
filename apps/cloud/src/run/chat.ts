// A message from the owner's phone, answered by the cloud half because the local half did not take it.
// Each message is a run. The run's last words are the reply. What it proposes waits in the inbox for the Mac.
import type { ChannelName, InboxAck } from "@egg/schema";
import type { ChatBegun } from "../channels/phone.ts";
import type { Core } from "../core.ts";
import { digestInfo } from "../store/digest.ts";
import { activeRun, type Run } from "../store/runs.ts";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";
import type { RunLoop } from "./loop.ts";
import type { Result } from "./stream-json.ts";

type Turn = { who: "owner" | "you"; text: string; at: string };
const LOG = "chat.log";
const QUEUE = "chat.queue";
const CHANNEL = "chat.channel";
/** True when the owner's last message was a voice note: the answer is said. */
const SPOKEN = "chat.spoken";
const KEPT_TURNS = 20;
/** Messages a run may send while it works, besides its reply. */
export const SAYS_PER_RUN = 4;
/** Proposals that change the egg. A finding is only a card. */
const CHANGES = `('data-ops', 'definition-patch', 'file')`;

export const chatChannel = (sql: Sql): ChannelName => getMeta<ChannelName>(sql, CHANNEL) ?? "telegram";

export function noteTurn(sql: Sql, who: Turn["who"], text: string, now: Date): void {
  const log = [...(getMeta<Turn[]>(sql, LOG) ?? []), { who, text: text.slice(0, 1500), at: now.toISOString() }];
  setMeta(sql, LOG, log.slice(-KEPT_TURNS));
}

/** What the run is told. The owner's messages are the owner speaking; everything else it reads is still data. */
export function chatTask(sql: Sql, channel: ChannelName, texts: string[], now: Date, spoken = false): string {
  const digest = digestInfo(sql);
  const earlier = getMeta<Turn[]>(sql, LOG) ?? [];
  return [
    `The owner is messaging you from their phone, through ${channel}. Opal on their Mac did not answer, so the Mac is asleep or Opal is closed, and you are answering from your cloud computer.`,
    `How to answer
- Short plain sentences, as in a chat. No emoji, no markdown, no tables. Your final answer is sent to them as the message, so it holds only what they should read.
- ${digest ? `You know the workspace as it was when the digest was sent: ${digest.sentAt}. It is now ${now.toISOString()}. If you answer from it and it is more than an hour old, say when it is from.` : "No digest has arrived, so you know nothing about their records. Say so if they ask about them."}
- You cannot change the workspace from here. Propose with egg-propose, and say the change waits for their Mac. Never say a change is done.
${spoken ? "- They sent a voice note. What follows is what was heard, so a name may be misspelt. Your answer is read aloud to them: a few sentences, nothing that only reads well.\n" : ""}- To ask them something, ask it in your answer. Their reply comes as the next message.
- Work that takes more than a minute: tell them you have started, once, with
  curl -s "$EGG_API/say" -H 'content-type: application/json' -d '{"text":"..."}'
- Signing in, a passkey or a CAPTCHA cannot be done from the chat. Say that it needs the helper's screen in Opal.`,
    earlier.length ? `Earlier in this chat\n${earlier.map((t) => `${t.who === "owner" ? "Owner" : "You"}: ${t.text}`).join("\n")}` : "",
    `${texts.length > 1 ? "New messages" : "New message"} from the owner\n${texts.join("\n")}`,
  ].filter(Boolean).join("\n\n");
}

/** Starts a run for these messages, or keeps them for when the run in flight ends. */
export async function beginChat(core: Core, loop: RunLoop, channel: ChannelName, texts: string[], spoken = false): Promise<ChatBegun> {
  const { sql } = core;
  const now = new Date();
  setMeta(sql, CHANNEL, channel);
  setMeta(sql, SPOKEN, spoken);
  if (activeRun(sql)) {
    setMeta(sql, QUEUE, [...(getMeta<string[]>(sql, QUEUE) ?? []), ...texts].slice(-10));
    return { ok: true };
  }
  const task = chatTask(sql, channel, texts, now, spoken);
  const begun = await loop.begin("chat", task);
  if (begun.run === null) return { ok: false, reason: "over-budget" };
  for (const text of texts) noteTurn(sql, "owner", text, now);
  return { ok: true };
}

/** The reply for a run that ended: its last words, or why there are none. */
export function chatReply(sql: Sql, run: Run): string {
  const outcome = run.outcome ?? "done";
  const result = getMeta<Result & { run: string }>(sql, "run.result");
  const waiting = sql.exec(`SELECT 1 FROM inbox WHERE run = ? AND kind IN ${CHANGES} AND acked_at IS NULL`, run.id).length;
  const said = outcome.startsWith("done") ? (result?.run === run.id && result.text.trim() ? result.text.trim().slice(0, 8000) : "Done.") : `I could not finish. ${outcome.slice(0, 300)}`;
  return waiting ? `${said}\n\nWaiting for your Mac: ${waiting}.` : said;
}

/** Called when any run ends. Sends a chat run's reply, then starts on messages that came in meanwhile. */
export async function afterRun(core: Core, loop: RunLoop, run: Run): Promise<void> {
  const { sql } = core;
  if (run.trigger === "chat") {
    const reply = chatReply(sql, run);
    noteTurn(sql, "you", reply, new Date());
    await core.say(reply, true).catch(() => false);
  }
  const queue = getMeta<string[]>(sql, QUEUE) ?? [];
  if (!queue.length) return;
  setMeta(sql, QUEUE, []);
  const begun = await beginChat(core, loop, chatChannel(sql), queue, getMeta<boolean>(sql, SPOKEN) ?? false);
  if (!begun.ok) await core.say("Today's budget is spent. Back tomorrow.").catch(() => false);
}

/** A run speaking before it is done. Only a chat run may, and only a few times. */
export async function sayNow(core: Core, text: string): Promise<{ ok: boolean; error?: string }> {
  const run = activeRun(core.sql);
  if (!run || run.trigger !== "chat") return { ok: false, error: "Only a run answering the owner's chat can say something there." };
  const said = getMeta<{ run: string; n: number }>(core.sql, "chat.said");
  const n = said?.run === run.id ? said.n : 0;
  if (n >= SAYS_PER_RUN) return { ok: false, error: "Enough for one run. Put the rest in your final answer." };
  const line = text.trim().slice(0, 2000);
  if (!line) return { ok: false, error: "text: say something" };
  setMeta(core.sql, "chat.said", { run: run.id, n: n + 1 });
  noteTurn(core.sql, "you", line, new Date());
  return { ok: await core.say(line) };
}

/** One line for the chat when the local half reports on changes a chat run proposed. null when none were. */
export function ackSummary(sql: Sql, results: InboxAck["results"]): string | null {
  const count = { applied: 0, held: 0, refused: 0 };
  for (const r of results) {
    if (r.note === "Already applied") continue;
    const mine = sql.exec(`SELECT 1 FROM inbox i JOIN runs r ON r.id = i.run WHERE i.seq = ? AND r.trigger = 'chat' AND i.kind IN ${CHANGES}`, r.seq).length > 0;
    if (mine) count[r.outcome === "applied" ? "applied" : r.outcome === "held" ? "held" : "refused"]++;
  }
  const lines = [
    count.applied ? `In your workspace now: ${count.applied}.` : "",
    count.held ? `Waiting for your choice in Opal: ${count.held}.` : "",
    count.refused ? `Did not fit: ${count.refused}.` : "",
  ].filter(Boolean);
  return lines.length ? lines.join(" ") : null;
}
