// Undo and redo for Build (plan/36-own-worlds.md): fifty steps back. A step is the whole scene as text, so a step
// back is exactly what was there. Pure.

export type History = {
  /** Says what the scene is now. Call it after every change; the same text twice is one step. */
  note(now: string): void;
  /** The scene one step back, or null at the start. */
  undo(): string | null;
  redo(): string | null;
  /** Forgets everything and starts from this. */
  reset(now: string): void;
  canUndo(): boolean;
  canRedo(): boolean;
};

export function createHistory(start: string, most = 50): History {
  let past: string[] = [];
  let future: string[] = [];
  let present = start;
  return {
    note(now) {
      if (now === present) return;
      past.push(present);
      if (past.length > most) past = past.slice(past.length - most);
      present = now;
      future = [];
    },
    undo() {
      const back = past.pop();
      if (back === undefined) return null;
      future.push(present);
      present = back;
      return present;
    },
    redo() {
      const on = future.pop();
      if (on === undefined) return null;
      past.push(present);
      present = on;
      return present;
    },
    reset(now) { past = []; future = []; present = now; },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  };
}
