import type { BubbleAttachment, ChannelName, ChatSource, RunOrigin } from "@egg/schema";
import type { Chain } from "../talks.ts";
import type { Effort } from "./effort.ts";
import type { DialogueTurn } from "./run-registry.ts";

/** `talk` is the conversation the turn belongs to, when it is not a thread. `chain` is set for a turn another hatchling's message started. `memory` names a session of its own, for work that is no part of any conversation. */
/** What a new turn does to the one in flight: end it, put it down until the new one is done, or leave it and run beside it. */
export type WhileBusy = "stop" | "pause" | "beside";
/** `busy` says what a chat turn does to the turn in flight. Without it, it takes its place. */
export type StartInput = {
  due?: string; zone?: string; step?: string; intakeId?: string; replyTo?: DialogueTurn; voiceTurn?: string; hatchling: string; request: string; origin: RunOrigin; source?: ChatSource; extra?: string; thread?: string; growthPath?: string; silent?: boolean; talk?: string; chain?: Chain; memory?: string; busy?: WhileBusy; attachments?: BubbleAttachment[];
  /** A resumed app task requires a handoff to a helper. */
  appTask?: boolean;
  /** The owner wrote through this chat channel, and the answer goes back through it. */
  channel?: ChannelName;
  /** Opal builds this run itself, even when it only delegates: the unseen polish of a page's layout (plan/42-polish.md). */
  builds?: boolean;
  /** Set on a run beside that does one part of a turn asking for several things: the whole turn it was split from. */
  part?: string;
  /** A piece of work done before, to pick up again in its own memory. `title` names new work beside. */
  topic?: string; title?: string; queue?: string;
  /** The owner's request this run picks up again. */
  again?: string;
  /** An interrupted run to claim and the progress to give its replacement. */
  interrupted?: string; continuation?: string;
  /** The owner set this as a goal: kept at, another way each try, until it is reached (plan/26-several-at-once.md). */
  goal?: boolean;
  /** The run that handed this work over: its request comes with it. `here`: a helper's words land in the owner's conversation. */
  from?: string; here?: boolean;
  /**
   * Something made apart from the hatchling's conversations (`makes.ts`): it runs in a folder beside, never ends, pauses
   * or steers the hatchling's own work, builds itself, hands nothing over, and is told to the hatchling's memory after.
   */
  make?: boolean;
  /** How hard the agent thinks. Unset is a build's middle amount. */
  effort?: Effort | (() => Effort | Promise<Effort>);
  /** Whether a chat turn is work for the owner, decided while it runs (runs/effort.ts). Unset: it is. Talk is no request. */
  asks?: Promise<boolean> };
