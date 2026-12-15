import { enqueue, nextWork, workFor, type ChatWork, type DueWork } from "./work-queue.ts";
import { currentAppUses } from "./app-access.ts";
// A message from the owner's phone, answered by the cloud half because the local half did not take it.
// Each message is a run. The run's last words are the reply. What it proposes waits in the inbox for the Mac.
import { expectedResult, newId, type ChannelName, type InboxAck } from "@egg/schema";
import type { ChatBegun } from "../channels/phone.ts";
import type { Core } from "../core.ts";
import { digestInfo } from "../store/digest.ts";
import { activeRun, getRun, type Run } from "../store/runs.ts";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";
import type { RunLoop } from "./loop.ts";
import type { Result } from "./stream-json.ts";

type Turn = { who: "owner" | "you"; text: string; at: string };
const LOG = "chat.log";
const QUEUE = "chat.queue";
const CHANNEL = "chat.channel";
const KEPT_TURNS = 20;
/** Messages a run may send while it works, besides its reply. */
export const SAYS_PER_RUN = 4;
/** Proposals that change the egg. A finding is only a card. */
const CHANGES = `('data-ops', 'definition-patch', 'file')`;

export const chatChannel = (sql: Sql): ChannelName => getMeta<ChannelName>(sql, CHANNEL) ?? "telegram";

export function noteTurn(sql: Sql, who: Turn["who"], text: string, now: Date, channel: string = "telegram"): void {
  const key = `${LOG}.${channel}`;
  const log = [...(getMeta<Turn[]>(sql, key) ?? []), { who, text: text.slice(0, 1500), at: now.toISOString() }];
  setMeta(sql, key, log.slice(-KEPT_TURNS));
}

/** What the run is told. The owner's messages are the owner speaking; everything else it reads is still data. */
export function chatTask(sql: Sql, channel: ChannelName, texts: string[], now: Date, spoken = false, conversation?: string): string {
  const digest = digestInfo(sql);
  const earlier = getMeta<Turn[]>(sql, `${LOG}.${conversation ?? channel}`) ?? [];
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
export async function beginChat(core: Core, loop: RunLoop, channel: ChannelName, texts: string[], spoken = false, request?: string, conversation?: string): Promise<ChatBegun> {
  const id = request ?? newId("rq");
  enqueue(core.sql, id, "chat", { channel, texts, spoken, request, conversation });
  await drainWork(core, loop);
  const row = core.sql.exec<{ state: string }>("SELECT state FROM work_queue WHERE id=?", id)[0];
  return row?.state === "over-budget" ? { ok: false, reason: "over-budget" } : { ok: true };
}

export async function drainWork(core: Core, loop: RunLoop): Promise<void> {
  const { sql } = core;
  const legacy = getMeta<string[]>(sql, QUEUE);
  if (legacy?.length) {
    for (const [index, text] of legacy.entries()) sql.exec("INSERT OR IGNORE INTO work_queue(id,trigger,payload,state,note) VALUES(?,'chat',?,'unresolved',?)", `legacy-chat-${index}`, JSON.stringify({ texts: [text] }), "Original reply destination unavailable");
    setMeta(sql, QUEUE, []);
  }
  while (!activeRun(sql)) {
    const work = nextWork(sql);
    if (!work) return;
    const chat = work.trigger === "chat" ? JSON.parse(work.payload) as ChatWork : null;
    const due = chat ? null : JSON.parse(work.payload) as DueWork;
    const task = chat ? chatTask(sql, chat.channel, chat.texts, new Date(), chat.spoken, chat.conversation) : due!.task;
    const accept = (run: string) => {
      sql.exec("UPDATE work_queue SET state='running', run=? WHERE id=?", run, work.id);
    };
    const begun = await loop.begin(work.trigger, task, accept, work.trigger === "conversation" ? work.id : undefined, due?.scope);
    if (begun.run === null) {
      if (begun.reason === "busy") return;
      sql.exec("UPDATE work_queue SET state=?, note=? WHERE id=?", begun.reason, "Daily budget reached", work.id);
      continue;
    }
    if (chat) for (const text of chat.texts) noteTurn(sql, "owner", text, new Date(), chat.conversation ?? chat.channel);
    return;
  }
}

/** The reply for a run that ended: its last words, or why there are none. */
export function chatReply(sql: Sql, run: Run): string {
  const outcome = run.outcome ?? "done";
  const result = getMeta<Result & { run: string }>(sql, "run.result");
  const waiting = sql.exec(`SELECT 1 FROM inbox WHERE run = ? AND kind IN ${CHANGES} AND acked_at IS NULL`, run.id).length;
  const words = run.answer?.trim() || (result?.run === run.id ? result.text.trim() : "");
  const said = outcome.startsWith("done") ? (words.slice(0, 8000) || "No answer was returned.") : `I could not finish. ${outcome.slice(0, 300)}`;
  return waiting ? `${said}\n\nWaiting for your Mac: ${waiting}.` : said;
}

/** Called when any run ends. Sends a chat run's reply, then starts on messages that came in meanwhile. */
export async function afterRun(core: Core, loop: RunLoop, run: Run): Promise<void> {
  const { sql } = core;
  const work = workFor(sql, run.id);
  if (work) sql.exec("UPDATE work_queue SET state='finished',note=? WHERE id=?", run.outcome, work.id);
  if (run.trigger === "chat") {
    const route: ChatWork = work ? JSON.parse(work.payload) : { channel: chatChannel(sql) };
    const expectation = expectedResult(route.texts?.join("\n") ?? "");
    const file = expectation === "file" || expectation === "markdown";
    const current = await currentAppUses(core, run.id);
    let verification = "unverified";
    let reply: string;
    if (!current) {
      reply = "I couldn’t verify the same app connection. Please ask again.";
    } else if (file) {
      const receipt = sql.exec<{ note: string }>("SELECT note FROM inbox WHERE run=? AND kind='file' AND note LIKE 'Verified file_%' ORDER BY seq DESC LIMIT 1", run.id)[0];
      if (receipt) verification = "verified";
      reply = receipt?.note ?? (sql.exec("SELECT seq FROM inbox WHERE run=? AND kind='file' AND acked_at IS NULL", run.id).length
        ? "The file is waiting for verification on your Mac." : "The requested file is missing.");
    } else {
      const last = getMeta<Result & { run: string }>(sql, "run.result");
      const answered = run.outcome?.startsWith("done") && (run.answer || last?.run === run.id && last.text);
      if (expectation === "answer" && answered) verification = "answered";
      reply = chatReply(sql, run);
    }
    if (work) sql.exec("UPDATE work_queue SET verification=? WHERE id=?", verification, work.id);
    if (!work?.delivery || work.delivery === "unknown" && route.request) {
      if (work) sql.exec("UPDATE work_queue SET delivery='unknown' WHERE id=?", work.id);
      const sent = await core.say(reply, true, route.channel, route.request, "reply").catch(() => null);
      if (sent === false && work) sql.exec("UPDATE work_queue SET delivery='unconfirmed' WHERE id=?", work.id);
      if (sent) {
        noteTurn(sql, "you", reply, new Date(), route.conversation ?? route.channel);
        if (work) sql.exec("UPDATE work_queue SET delivery='sent' WHERE id=?", work.id);
      }
    }
  }
  await drainWork(core, loop);
}

/** Resume a committed run whose completion callback or reply acknowledgement was interrupted. */
export async function flushReplies(core: Core): Promise<void> {
  for (const row of core.sql.exec<{channel:ChannelName; request:string;operation:string;text:string}>("SELECT * FROM reply_outbox WHERE state IN ('pending','sending') ORDER BY rowid")) {
    core.sql.exec("UPDATE reply_outbox SET state='sending' WHERE operation=?",row.operation);
    const sent = await core.say(row.text,false,row.channel,row.request,row.operation).catch(() => null);
    if (sent !== null) core.sql.exec("UPDATE reply_outbox SET state=? WHERE operation=?",sent ? "sent" : "unknown",row.operation);
  }
}
export async function recoverWork(core: Core, loop: RunLoop): Promise<void> {
  await flushReplies(core);
  for (const row of core.sql.exec<{run: string}>(`SELECT q.run FROM work_queue q JOIN runs r ON r.id=q.run
    WHERE r.status='done' AND (q.state='running' OR (q.trigger='chat' AND (q.delivery IS NULL OR q.delivery='unknown' AND json_extract(q.payload,'$.request') IS NOT NULL))) ORDER BY q.rowid`)) {
    const run = getRun(core.sql, row.run);
    if (run) await afterRun(core, loop, run);
  }
  await drainWork(core, loop);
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
  if (!(await currentAppUses(core, run.id)) || activeRun(core.sql)?.id !== run.id) return { ok: false, error: "Could not verify the current run and app connections." };
  setMeta(core.sql, "chat.said", { run: run.id, n: n + 1 });
  const work = workFor(core.sql, run.id);
  const route = work ? JSON.parse(work.payload) as ChatWork : undefined;
  noteTurn(core.sql, "you", line, new Date(), route?.conversation ?? route?.channel);
  return { ok: await core.say(line, false, route?.channel, route?.request, `progress-${n + 1}`) };
}

/** One line for the chat when the local half reports on changes a chat run proposed. null when none were. */
export function ackSummary(sql: Sql, results: InboxAck["results"]): string | null {
  const count = { applied: 0, held: 0, refused: 0 };
  for (const r of results) {
    if (r.note === "Already applied") continue;
    const mine = sql.exec(`SELECT 1 FROM inbox i JOIN runs r ON r.id = i.run WHERE i.seq = ? AND r.trigger = 'chat' AND i.kind IN ${CHANGES}`, r.seq).length > 0;
    if (!mine) continue;
    if (r.note?.startsWith("Verified file_") || r.note === "Requested file unverified") return r.note;
    count[r.outcome === "applied" ? "applied" : r.outcome === "held" ? "held" : "refused"]++;
  }
  const lines = [
    count.applied ? `In your workspace now: ${count.applied}.` : "",
    count.held ? `Waiting for your choice in Opal: ${count.held}.` : "",
    count.refused ? `Did not fit: ${count.refused}.` : "",
  ].filter(Boolean);
  return lines.length ? lines.join(" ") : null;
}
