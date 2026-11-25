// A lesson: what the owner showed a hatchling in its browser, step by step. Each step holds what was done, in a
// form a program can play back, and the same in plain words. A run plays the steps and, at one that fails, does
// that step itself from the plain words. A password is never kept.
import { z } from "zod";

export const LESSON_ACTS = ["open", "click", "fill", "press", "select", "check", "scroll"] as const;
export type LessonAct = (typeof LESSON_ACTS)[number];

/** How a step finds what it acts on: by what a person would call it first, by where it sits in the page last. */
export const LessonTarget = z.strictObject({
  role: z.string().max(30).optional(),
  name: z.string().max(120).optional(),
  label: z.string().max(120).optional(),
  placeholder: z.string().max(120).optional(),
  text: z.string().max(120).optional(),
  testId: z.string().max(80).optional(),
  css: z.string().max(300).optional(),
});
export type LessonTarget = z.infer<typeof LessonTarget>;

/** A step as the recorder writes it, before it has its plain words. */
export const RawStep = z.strictObject({
  act: z.enum(LESSON_ACTS),
  url: z.string().max(2000).optional(),
  target: LessonTarget.optional(),
  /** The text typed, the option picked, the key pressed, or "on" and "off" for a tick. */
  value: z.string().max(500).optional(),
  /** How far down the page, for a scroll. */
  y: z.number().int().min(0).optional(),
  /** A password was typed here. It is not kept, and the step is never played back. */
  secret: z.boolean().optional(),
});
export type RawStep = z.infer<typeof RawStep>;

export const LessonStep = RawStep.extend({ say: z.string().min(1).max(120) });
export type LessonStep = z.infer<typeof LessonStep>;

export const LESSON_MAX = 60;
export const Lesson = z.strictObject({ at: z.string(), steps: z.array(LessonStep).min(1).max(LESSON_MAX) });
export type Lesson = z.infer<typeof Lesson>;

const quote = (text: string | undefined, max = 40): string => {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t ? `"${t.length > max ? `${t.slice(0, max - 1)}…` : t}"` : "";
};

/** What a person would call the thing a step acts on. */
function called(t: LessonTarget | undefined): string {
  if (!t) return "";
  const what = quote(t.name ?? t.label ?? t.text ?? t.placeholder);
  const kind = t.role && !["generic", "textbox", "combobox", "searchbox"].includes(t.role) ? ` ${t.role}` : "";
  return what ? `${what}${kind}` : t.role ? `the ${t.role}` : "it";
}

function site(url: string | undefined): string {
  try {
    const u = new URL(url ?? "");
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.host}${path.length > 40 ? `${path.slice(0, 39)}…` : path}`;
  } catch {
    return (url ?? "").slice(0, 60);
  }
}

/** A recorded step in plain words. The owner may rewrite them. */
export function sayStep(s: RawStep): string {
  const where = called(s.target);
  const say = (() => {
    switch (s.act) {
      case "open": return `Open ${site(s.url)}`;
      case "click": return `Click ${where}`;
      case "fill": return s.secret ? `Type the password in ${where}` : `Type ${quote(s.value) || "nothing"} in ${where}`;
      case "press": return `Press ${s.value ?? "Enter"}`;
      case "select": return `Choose ${quote(s.value)} in ${where}`;
      case "check": return `${s.value === "off" ? "Untick" : "Tick"} ${where}`;
      case "scroll": return s.y ? "Scroll down the page" : "Scroll to the top";
    }
  })();
  return say.slice(0, 120);
}

/** The recorder's steps, checked and given their plain words. One that does not fit is left out. */
export function lessonSteps(raw: unknown): LessonStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: LessonStep[] = [];
  for (const item of raw) {
    const step = RawStep.safeParse(item);
    if (step.success) steps.push({ ...step.data, say: sayStep(step.data) });
  }
  return steps.slice(0, LESSON_MAX);
}
