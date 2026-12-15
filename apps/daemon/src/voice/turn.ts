import { appConnectionFacts, savedVoiceCueText, type LocalVoiceTurn, type VoiceLine } from "@egg/schema";
import { speaksOf } from "../config.ts";
import type { Services } from "../services.ts";
import { HttpError } from "../http/router.ts";
import { appMark, appStatus } from "../cloud/app-access.ts";
import { quickVoice } from "./quick.ts";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export async function spokenTurn(s: Services, turn: LocalVoiceTurn, text: string, who = "h_first", context?: string, heard?: string): Promise<{ line: VoiceLine | null }> {
  if (!uuid.test(turn.id) || !text || typeof turn.thread !== "string") throw new HttpError(400, "Invalid spoken turn");
  if (turn.thread !== s.stage.thread) throw new HttpError(409, "Conversation changed");
  const db = s.egg.db;
  const key = `voice:turn:${turn.id}`;
  // Claim synchronously, before either request yields. A replay cannot create another run.
  const talk = who === "h_first" ? undefined : s.talks.helper(who);
  if (db.meta(key) || s.stage.echo(text, talk, turn.id)) return { line: null };
  db.setMeta(key, "submitted");
  // Capture the conversation before the thinker adds the current transcript. Neither model waits for the other.
  // A spoken turn only comes from the voice on this Mac, which also listens when live voice cannot open.
  const speaking = speaksOf(s.settings);
  const recent = speaking ? s.stage.dialogue(talk ?? turn.thread, 12) : [];
  const fast = speaking && !recent.at(-1)?.setupGuide ? quickVoice(s, text, turn, who, recent, heard).catch(() => null) : null;
  // The thinker's own session contains its replies. The fast voice can have said something else.
  const played = recent.filter(b => b.spokenReply).map(b => ({ user: b.text.slice(0, 400), reply: b.spokenReply!.text }));
  const previous = played.length ? "Earlier fast replies the user heard in this conversation: " + JSON.stringify(played) : "";
  const thinkerContext = [context, previous].filter(Boolean).join("\n\n") || undefined;
  void s.turn(text, who, thinkerContext, heard, false, [], false, turn.id, undefined, savedVoiceCueText(turn.receipt) ? turn.receipt : undefined).catch(() => s.egg.stream.emit({ type: "notice", text: "Could not start the reply" }));
  const line = await fast;
  if (line) db.setMeta(key, JSON.stringify(line));
  return { line };
}

/** The candidate belongs in history only if audio actually started. */
export function heardLine(s: Services, id: string): void {
  if (!uuid.test(id)) return;
  const line = s.egg.db.meta(`voice:turn:${id}`);
  if (!line?.startsWith("{")) return;
  const receipt = s.egg.db.meta(`voice:heard:${id}`) ?? JSON.stringify({ ...JSON.parse(line), at: new Date().toISOString() });
  s.egg.db.setMeta(`voice:heard:${id}`, receipt);
  const updated = s.egg.db.get<{ id: string; talk: string | null }>(
    `UPDATE stage SET json = json_set(json, '$.spokenReply', json(?))
     WHERE kind = 'bubble' AND json_extract(json,'$.voiceTurn') = ? AND json_extract(json,'$.who') = 'user'
       AND json_extract(json,'$.spokenReply') IS NULL
     RETURNING id, json_extract(json,'$.talk') AS talk`, receipt, id);
  if (updated) s.egg.stream.emit({ type: "voice.heard", bubble: updated.id, talk: updated.talk ?? undefined, line: JSON.parse(receipt) });
}

/** The live voice already owns the transcript. Hand work over without a second user bubble. */
export async function hostedTurn(s: Services, b: { task: string; screen?: string; refs?: string[]; hatchling?: string; goal?: boolean }) {
  const hatchling = b.hatchling && s.egg.definition.hatchlings[b.hatchling] ? b.hatchling : "h_first";
  const thread = hatchling === "h_first" ? s.stage.thread : s.talks.helper(hatchling);
  const context = [
    "The live voice handles acknowledgment. Use tools without announcing them. Reply directly with the result, a necessary question or a problem. For app setup, check offer_setup before recommending a connection. Set resume=true for blocked work. Wait for verification before reporting access.",
    typeof b.screen === "string" && b.screen ? "Current UI labels and data:\n" + b.screen.slice(0, 6500) : "",
    b.refs?.length ? `The user is referring to: ${b.refs.join(", ")}` : "",
  ].filter(Boolean).join("\n");
  const account = s.reach.setupMark;
  const mark = appMark(s);
  const apps = appStatus(s, b.task);
  await s.turn(b.task, hatchling, context, undefined, true, [], b.goal === true);
  const turn = s.runs.currentTurn(thread);
  const operation = turn?.hosted && turn.words === b.task
    ? s.runs.running(hatchling).find(r => s.runs.replyTo(r.id) === turn)?.id : undefined;
  return {
    pending: true,
    ...(account !== s.reach.setupMark ? appConnectionFacts([], [], "", false) : await (mark === appMark(s) ? apps : appStatus(s, b.task))),
    operation: operation ?? null,
    instruction: "Stop silently. Apps confirms the listed connections. Others are unknown. The requested work is pending. The reply is delivered separately. Do not retry or announce progress.",
  };
}
