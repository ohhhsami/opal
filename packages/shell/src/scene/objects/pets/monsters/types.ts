import type { Form } from "../form.ts";

/** What the picker says of one monster. */
export type MonsterInfo = { name: string; element: string; colour: string };
/** One monster: a form for each stage, 1 (newly hatched) to 4, so growing is evolving. */
export type Monster = { info: MonsterInfo; form(stage: number): Form };
