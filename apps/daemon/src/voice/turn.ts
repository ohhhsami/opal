import type { LocalVoiceTurn, VoiceLine } from "@egg/schema";
import { speaksOf } from "../config.ts";
import type { Services } from "../services.ts";
import { HttpError } from "../http/router.ts";
import { quickVoice } from "./quick.ts";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export async function spokenTurn(s: Services, turn: LocalVoiceTurn, text: string, who = "h_first", context?: string, heard?: string): Promise<{ line: VoiceLine | null }> {
  if (!uuid.test(turn.id) || !text || typeof turn.thread !== "string") throw new HttpError(400, "Invalid spoken turn");
  if (turn.thread !== s.stage.thread) throw new HttpError(409, "Conversation changed");
  const db = s.egg.db;
  const key = `voice:turn:${turn.id}`;
  // Claim synchronously, before either request yields. A replay cannot create another run.
  if (db.meta(key) || s.stage.echo(text, who === "h_first" ? undefined : s.talks.helper(who))) return { line: null };
  db.setMeta(key, "submitted");
  void s.turn(text, who, context, heard, false, [], false, turn.id).catch(() => s.egg.stream.emit({ type: "notice", text: "Could not start the reply" }));
  const line = s.settings.ears === "local" && speaksOf(s.settings) ? await quickVoice(s, text, turn) : null;
  if (line) db.setMeta(key, JSON.stringify(line));
  return { line };
}

/** The candidate belongs in history only if audio actually started. */
export function heardLine(s: Services, id: string): void {
  if (!uuid.test(id)) return;
  const line = s.egg.db.meta(`voice:turn:${id}`);
  if (!line?.startsWith("{")) return;
  s.egg.db.setMeta(`voice:heard:${id}`, line);
  const updated = s.egg.db.get<{ id: string; talk: string | null }>(
    `UPDATE stage SET json = json_set(json, '$.spokenReply', json(?))
     WHERE kind = 'bubble' AND json_extract(json,'$.voiceTurn') = ? AND json_extract(json,'$.who') = 'user'
       AND json_extract(json,'$.spokenReply') IS NULL
     RETURNING id, json_extract(json,'$.talk') AS talk`, line, id);
  if (updated) s.egg.stream.emit({ type: "voice.heard", bubble: updated.id, talk: updated.talk ?? undefined, line: JSON.parse(line) });
}
