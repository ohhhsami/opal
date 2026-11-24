// The saved text of recent turns, kept so a dropped session can be resumed.
export type Turn = { role: "user" | "assistant"; text: string };

export type TurnLog = {
  /** Add a transcript fragment exactly as received. */
  add(role: Turn["role"], delta: string): void;
  /** Recent turns, oldest first, trimmed. */
  list(): Turn[];
};

const TURN_MAX_CHARS = 800;

export function turnLog(seed: Turn[] = [], max = 40): TurnLog {
  const turns: Turn[] = seed.map((t) => ({ ...t }));
  return {
    add(role, delta) {
      const last = turns.at(-1);
      if (last?.role === role) last.text += delta;
      else turns.push({ role, text: delta });
      if (turns.length > max) turns.splice(0, turns.length - max);
    },
    list: () =>
      turns
        .map((t) => ({ role: t.role, text: t.text.replace(/\s+/g, " ").trim().slice(-TURN_MAX_CHARS) }))
        .filter((t) => t.text),
  };
}
