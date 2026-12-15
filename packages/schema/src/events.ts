// What travels on the egg's numbered event stream, and the shapes the app and daemon share around runs.
import { CHART_KINDS } from "./charts.ts";
import { z } from "zod";
import { QuerySpec, type EggRecord } from "./query.ts";
import { View } from "./page.ts";
import type { CloudModel } from "./cloud-model.ts";
import type { Approval, CloudAgent } from "./cloud.ts";
import type { Pin } from "./pins.ts";
import type { Suggestion } from "./suggestions.ts";
import type { ChannelCall, OutMessage } from "./contacts.ts";
import type { ChannelName } from "./channels.ts";
import type { CreatureDoc } from "./creature.ts";

/** One event vocabulary for every agent interface. */
export type RunEvent =
  | { type: "text_delta"; text: string }
  | { type: "thinking_delta"; text: string }
  /**
   * The agent has begun writing a tool call. Its input is not complete yet. For a card, `hint` carries what has
   * been written so far that is worth showing early; the event is sent again when the hint grows. For a write
   * to a page, collection or view file, it carries the file's place in the definition (`path`) and, where the
   * whole file is being written, its text so far (`text`).
   */
  | { type: "tool_start"; id: string; name: string; hint?: { progress?: string; kind?: string; title?: string; topic?: string; path?: string; text?: string } }
  | { type: "tool_use"; id: string; name: string; input: unknown; label: string }
  | { type: "tool_result"; id: string; ok: boolean; summary?: string }
  | { type: "usage"; tokens: number; costUsd?: number }
  /** The agent ran out of room and replaced the earlier part of its conversation with a summary. */
  | { type: "compacted" }
  /** The agent's own conversation, as soon as it has one, so a run cut off by a restart can be continued in it. */
  | { type: "session"; id: string }
  | { type: "status"; status: RunStatus; note?: string }
  | { type: "error"; message: string };

/** `paused` is work put down so that a newer turn can be done first. It is picked up again when that turn ends. */
export type RunStatus = "queued" | "running" | "checking" | "waiting" | "paused" | "done" | "failed" | "stopped" | "over-budget";

export type RunOrigin = "chat" | "bus" | "schedule" | "growth" | "review" | "action" | "message" | "computer";
export type ChatSource = RunOrigin | "approval" | "task";
/** Older messages with no recorded origin belong to the conversation. */
export function isDialogue(item: { source?: ChatSource }): boolean {
  return !item.source || item.source === "chat";
}

export type Run = {
  unfinished?: { status: "open" | "waiting"; note: string | null; said: string | null };
  queue?: string;
  title?: string;
  source?: ChatSource;
  id: string;
  hatchling: string;
  request: string;
  status: RunStatus;
  startedAt: string;
  endedAt?: string | null;
  commit?: string | null;
  tokens: number;
  note?: string | null;
  session?: string | null;
};

/** How a made picture is drawn (plan/31-pictures.md). */
export const PICTURE_STYLES = ["photo", "illustration", "vector", "logo", "identity", "story"] as const;
export type PictureStyle = (typeof PICTURE_STYLES)[number];

export const CARD_KINDS = ["note", "table", "chart", "diagram", "image", "view", "embed", "file", "choice"] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** What a point on a card means, shown as colour: good, needs attention, a problem, plain information, an idea. */
export const CARD_TONES = ["green", "amber", "red", "blue", "violet"] as const;
export type CardTone = (typeof CARD_TONES)[number];

/** One point on a note: a few words, with an icon and a tone that carry its meaning before it is read. */
export const CardItem = z.strictObject({
  icon: z.string().max(40).optional(),
  tone: z.enum(CARD_TONES).optional(),
  label: z.string().min(1).max(48),
  text: z.string().max(110).optional(),
});
export type CardItem = z.infer<typeof CardItem>;

export const CardContent = z.strictObject({
  title: z.string().max(60).optional(),
  /** note: one or two short sentences. Anything with several parts goes in `items`. */
  text: z.string().max(1200).optional(),
  /** note: the points, each read at a glance. */
  items: z.array(CardItem).max(8).optional(),
  /** table and chart: by reference, or small inline rows for things that are not in the egg */
  query: QuerySpec.optional(),
  fields: z.array(z.string()).optional(),
  columns: z.array(z.string().max(40)).max(8).optional(),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))).max(40).optional(),
  chart: z.enum(CHART_KINDS).optional(),
  target: z.number().nonnegative().optional(),
  /** diagram */
  mermaid: z.string().max(4000).optional(),
  /** image: a picture id kept in the egg, or an address. Its caption is `text`. */
  url: z.string().optional(),
  /** image: up to six pictures read in order, each with a few words: a story in scenes, an identity in its pieces. */
  frames: z.array(z.strictObject({ url: z.string(), text: z.string().max(110).optional() })).min(1).max(6).optional(),
  /** view: a saved view id, or a whole view spec */
  view: z.union([z.string(), View]).optional(),
  /** embed */
  html: z.string().optional(),
  /** file: a file id kept in the egg (the file tool), shown as a preview of what it is: a document, a sheet, slides, a video. Its name is `title`. */
  file: z.string().max(80).optional(),
  /** choice */
  question: z.string().max(160).optional(),
  options: z.array(z.string().max(60)).min(2).max(5).optional(),
  askId: z.string().optional(),
  /** choice: more than one option may be picked. A choice can always be answered in the owner's own words too. */
  several: z.boolean().optional(),
  /** choice: an offer. Each option but the last starts this hatchling's work, so its name goes in front of each. */
  doer: z.string().optional(),
  /** note: the colour of a note the owner put down, as a sticky note is coloured. */
  tint: z.enum(["blue", "red", "green", "amber", "violet"]).optional(),
  sources: z.array(z.string()).optional(),
});
export type CardContent = z.infer<typeof CardContent>;

export const Card = z.strictObject({
  id: z.string(),
  kind: z.enum(CARD_KINDS),
  content: CardContent,
  /** The subject the card belongs to, in a few words. Cards on one topic sit together in a section of the canvas. */
  topic: z.string().max(40).optional(),
  nextTo: z.string().optional(),
  side: z.enum(["right", "left", "below", "above"]).optional(),
  by: z.string().optional(),
  /** Where the owner put it on the canvas. A card with a place keeps it; the rest are laid out in sections. */
  at: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  /** The group the owner put it in: picked, moved and removed with the rest of the group. */
  group: z.string().max(40).optional(),
});
export type Card = z.infer<typeof Card>;

/** The colours the owner draws in on the canvas: the ink of the page, or one of the tones. */
export const INK_COLOURS = ["ink", "red", "orange", "amber", "yellow", "green", "teal", "blue", "violet", "pink"] as const;
export type InkColour = (typeof INK_COLOURS)[number];

/** One line drawn by hand on the canvas, in the canvas's own coordinates: x, y, x, y and so on. */
export const InkStroke = z.strictObject({
  id: z.string(),
  colour: z.enum(INK_COLOURS),
  width: z.number().min(1).max(40),
  points: z.array(z.number()).min(2).max(8000),
  /** A straight line with a head at its end, from the first point to the last. */
  arrow: z.boolean().optional(),
  /** arrow: a head at both ends, or at neither. Left out, one head at the end. */
  heads: z.enum(["none", "both"]).optional(),
  /** Left out, the line is unbroken. */
  dash: z.enum(["dashed", "dotted"]).optional(),
  group: z.string().max(40).optional(),
});
export type InkStroke = z.infer<typeof InkStroke>;

export const BOARD_ITEM_KINDS = ["note", "text", "shape", "section", "table", "badge", "sticker"] as const;
export const BOARD_SHAPES = ["rect", "pill", "ellipse", "diamond", "triangle", "hexagon", "star", "bubble"] as const;
export type BoardShape = (typeof BOARD_SHAPES)[number];
export type BoardItemKind = (typeof BOARD_ITEM_KINDS)[number];

/**
 * Something the owner put on the canvas by hand, other than a line: a sticky note, words, a shape, a section
 * that holds what is inside it, a table, a numbered badge, or an icon sticker. In the canvas's own coordinates.
 */
export const BoardItem = z.strictObject({
  id: z.string().regex(/^bi_/),
  kind: z.enum(BOARD_ITEM_KINDS),
  x: z.number(),
  y: z.number(),
  w: z.number().min(8).max(8000),
  h: z.number().min(8).max(8000),
  colour: z.enum(INK_COLOURS).default("ink"),
  /** note, text, shape, section: the words on it, the section's title. badge: what it shows instead of its number. */
  text: z.string().max(2000).optional(),
  /** How large the words are. A note with neither this nor `font` fits its words to its paper. */
  size: z.enum(["s", "m", "l", "xl"]).optional(),
  /** The words' size in pixels, when a corner was dragged: it wins over `size`. */
  font: z.number().min(6).max(400).optional(),
  face: z.enum(["sans", "serif", "mono"]).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strike: z.boolean().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  /** note and shape: where the words sit from top to bottom. */
  valign: z.enum(["top", "middle", "bottom"]).optional(),
  /** shape */
  shape: z.enum(BOARD_SHAPES).optional(),
  /** shape, section, badge, sticker: filled with a tint of its colour, solid, or only outlined. */
  fill: z.enum(["tint", "solid", "none"]).optional(),
  /** shape and section: the outline, unbroken when left out, and how wide it is. */
  stroke: z.enum(["dashed", "dotted"]).optional(),
  line: z.number().min(0).max(12).optional(),
  /** table: false when its first row is not a header. */
  header: z.boolean().optional(),
  /** table: the cells, row by row. */
  cells: z.array(z.array(z.string().max(200)).max(12)).max(40).optional(),
  /** badge: its number. */
  n: z.number().int().min(1).max(999).optional(),
  /** sticker: an icon name from the fixed set. Never emoji. */
  icon: z.string().max(40).optional(),
  /** Higher sits above lower. Sections always sit beneath everything else. */
  z: z.number().optional(),
  group: z.string().max(40).optional(),
});
export type BoardItem = z.infer<typeof BoardItem>;

export const ARRANGEMENTS = ["answer", "plan", "impact", "review", "compare", "timeline", "interview"] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

export type ProposalKind = "rail-view" | "data-ops" | "definition" | "structure" | "bus" | "scope" | "grow" | "merge" | "question" | "conflict" | "world-post";
export type Proposal = {
  id: string;
  at: string;
  hatchling: string;
  run?: string | null;
  kind: ProposalKind;
  title: string;
  why: string;
  payload: unknown;
  /** A before and after the user can read: sample rows for data, changed files for a definition change. */
  preview?: unknown;
  status: "waiting" | "accepted" | "declined" | "stale" | "expired";
  sources?: string[];
  flags?: string[];
};

export type TimelineEntry = {
  id: string;
  at: string;
  kind: "data" | "definition" | "structure";
  actor: string;
  summary: string;
  reason?: string | null;
  run?: string | null;
  batch?: number | null;
  commit?: string | null;
  undone?: boolean;
};

export type RunDetails = {
  failure: string | null;
  note: string | null;
  lastSave: Pick<TimelineEntry, "at" | "summary" | "reason" | "undone"> | null;
};

/** `mark` is a place in the thread rather than something said: where the earlier part was summarised. */
/** `talk` is set when the bubble belongs to a talk (a conversation other than a thread with Opal). */
export type BubbleAttachment = { id: string; name: string; mime: string; size: number };
/** The Settings control an owner can open from an optional setup guide. */
export type SetupTarget = { kind: "computers"; hatchling: string; retry?: string } | { kind: "retry-access" } | { kind: "retry-computer"; hatchling: string; full?: boolean } | { kind: "model-usage" } | ({ kind: "helper-model"; hatchling: string } & CloudModel) | { kind: "model-key"; provider: "openai" | "anthropic" } | { kind: "app"; name: string } | { kind: "channel"; name: ChannelName } | { kind: "heartbeat" | "cloud" | "polish" | "computer" | "account" };
export type SetupGuide = { target: SetupTarget; steps: string[] };
/** A setup card opens the owner's controls. It never grants access itself. */
export type SetupRequest = SetupGuide & { id: string; hatchling: string; title: string };
/** `topic` names the piece of work the words came from, when it ran beside the hatchling's own. */
export type Bubble = { setupGuide?: SetupGuide; requestedReply?: boolean; personalOriginal?: import("./personal.ts").ItemRef; personalView?: import("./personal.ts").PersonalPlace; receipt?: import("./voice-cues.ts").SavedVoiceCue; source?: ChatSource; voiceTurn?: string; spokenReply?: import("./local-voice.ts").PlayedVoiceLine; id: string; who: "user" | "hatchling"; hatchling?: string; talk?: string; text: string; at: string; run?: string; topic?: string; mark?: "compacted"; attachments?: BubbleAttachment[];
  /** Came in, or went out, through this chat channel. */
  channel?: ChannelName };

/** One piece of work a hatchling has in flight: its own, or one beside it, with a short name and what it is doing now. */
/**
 * Something the owner asked for, kept until it is really done (plan/26-several-at-once.md). `working`: a run is on it.
 * `waiting`: it needs the owner (a question, a change held, a clash, a plan that waits for a yes). `open`: not done and
 * nothing on it. `done` and `dropped` close it; only the owner drops one.
 */
export type RequestStatus = "working" | "waiting" | "open" | "done" | "dropped";
/** `goal`: kept at, another way each try, until it is reached or dropped. `tries` so far. `options`: the ways that come closest, when there is none. */
/** `said`: what its hatchling last said about it, such as the question it waits on. */
export type WorkQuestion = { askId: string; question: string; options: string[]; several?: boolean };
export type PendingWorkStep = { id: string; run: string | null; state: string; title?: string };
export type OwnerRequest = { retryAt?: number; completionCheck?: "checking" | "pending" | "unconfirmed"; pendingStep?: PendingWorkStep; ownerWords?: string; questions?: (WorkQuestion & { card: string; optional?: boolean })[]; nextStep?: string; queue?: string; id: string; at: string; hatchling: string; title: string; text: string; run: string | null; topic: string | null; status: RequestStatus; note: string | null; goal: boolean; tries: number; options: string[]; said: string | null };

/** `asking` is the question it waits on, to answer where the work is watched. */
/** `talk`: set for something being made apart (a make conversation), so whoever asked for it can follow it. */
export type WorkItem = { source?: ChatSource; queue?: string; run: string; title: string; status: RunStatus; line: string | null; beside: boolean; goal?: boolean; talk?: string; asking?: WorkQuestion };

/**
 * A conversation that is not a thread. `helper`: the user and one helper. `pair`: two hatchlings on their own.
 * `group`: several hatchlings, and the user when `user` is set. `make`: the user and one hatchling about one thing
 * being made apart from its threads (a game, a world, a figure, a body), named by `title`.
 */
export type TalkInfo = { id: string; kind: "helper" | "pair" | "group" | "make"; members: string[]; user: boolean; at: string; bubbles: number; title?: string };

/** One conversation, with the canvas that belongs to it. */
export type DailyHandoff = { previous: string; summary: string; cards: { id: string; thread: string; title: string }[] };
export type ThreadInfo = { id: string; title: string; at: string; bubbles: number; cards: number };

/** One numbered stream per egg. The app resumes from the last number it saw. */
export type StreamEvent = { seq: number; at: string } & (
  | { type: "personal"; seq: number; at: string }
  | { type: "data"; batch: number; actor: string; upserts: EggRecord[]; removed: string[] }
  | { type: "definition"; commit: string | null; reason: string }
  /** `beside` marks a run that a hatchling started beside the one it was already in. */
  | { type: "run"; thread?: string; source?: ChatSource; run: string; hatchling: string; event: RunEvent; beside?: boolean; hosted?: boolean; voiceTurn?: string; conversational?: boolean }
  | { type: "voice.heard"; bubble: string; talk?: string; line: import("./local-voice.ts").PlayedVoiceLine }
  | { type: "voice.question"; turn: string; question: string }
  | { type: "bubble"; bubble: Bubble }
  | { type: "card"; card: Card; arrangement?: Arrangement; deliveryThread?: string }
  | { type: "card.remove"; id: string }
  | { type: "ink"; stroke: InkStroke }
  | { type: "ink.remove"; ids: string[] }
  | { type: "item"; item: BoardItem }
  | { type: "item.remove"; ids: string[] }
  /** The current conversation changed: what is said and drawn now belongs to another thread. */
  | { type: "thread"; id: string }
  | { type: "talks" }
  | { type: "activity"; run: string; hatchling: string; line: string | null }
  /** Every piece of work a hatchling has in flight, whole each time. Empty when it has none. */
  | { type: "work"; hatchling: string; work: WorkItem[] }
  /** What the owner asked for in this conversation that is not done yet, whole each time. */
  | { type: "requests"; requests: OwnerRequest[]; otherDecisions?: OwnerRequest[] }
  | { type: "proposal"; proposal: Proposal }
  /** What one hatchling's cloud computer is waiting on the owner for, whole each time. Empty when nothing is. */
  | { type: "approvals"; hatchling: string; approvals: Approval[] }
  /** Messages to other people waiting for the owner's yes, whole each time (plan/30-reaching-others.md). */
  | { type: "messages"; messages: OutMessage[] }
  /** Who is in a phone booth now, whole each time: writing through a channel, or being written to. */
  | { type: "calls"; calls: ChannelCall[] }
  /** The cloud run could not start without a model credential; open the named CLI login or API key field. */
  | { type: "cloud-auth-needed"; hatchling: string; agent: CloudAgent; access?: "subscription" | "key"; message?: string }
  /** Which hatchlings' computers in the cloud are at work now. */
  | { type: "computers"; hatchlings: string[] }
  /** The whiteboard has new lines written: ask for the room again. */
  | { type: "board" }
  | { type: "growth"; subject: string }
  | { type: "arrival"; hatchling: string }
  | { type: "open"; target: string }
  | { type: "notice"; text: string }
  /** A hatchling put a thing online: its sharing opens, with the address and its code (plan/34-publishing.md). */
  | { type: "published"; source: string; title: string; gameTalk?: string }
  /** The helper that writes in the world, its leave-out list or what it posted changed: ask again (plan/49-world-posts.md). */
  | { type: "world-posts" }
  /** What is pinned to the rail, whole each time. */
  | { type: "pins"; pins: Pin[] }
  /** What the owner still needs to set up, including helper model access. */
  | { type: "setup.open"; id: string; thread: string }
  | { type: "apps"; status: import("./app-access.ts").AppStatus }
  | { type: "setups"; setups: SetupRequest[] }
  /** What the heartbeat raised that is still open, whole each time. */
  | { type: "nudges"; nudges: Suggestion[] }
  /** A creature a hatchling has written and the owner has not kept yet, on the turntable (plan/37-creatures.md). */
  | { type: "creature.draft"; draft: CreatureDraft }
  /** The draft is gone: kept, or let go. */
  | { type: "creature.draft.drop"; id: string }
);
/**
 * A made creature waiting for Keep. `for` is whose body it is: a hatchling's (kept in the egg) or the owner's own
 * figure in the world (kept on the network). `fixed` is what the clamp changed; `seen` what looking at it found.
 */
export type CreatureDraft = { id: string; doc: CreatureDoc; for: "hatchling" | "me"; hatchling?: string; fixed: string[]; seen: string[]; at: string };
export type StreamEventBody = StreamEvent extends infer E ? (E extends { seq: number } ? Omit<E, "seq" | "at"> : never) : never;

/** The one focus signal: what the user is indicating right now, whatever the source. */
export type Focus = { ref: string; kind: string; label: string; source: "mouse" | "keyboard" | "hand"; at: number };

/** Typed-judgment contract. A judge flags or routes; it never blocks. */
export type JudgeQuestion =
  | { type: "yesno"; name: string; instructions: string }
  | { type: "choice"; name: string; instructions: string; choices: { value: string; description: string }[] }
  | { type: "score"; name: string; instructions: string; levels: { label: string; description: string }[] };
export type JudgeAnswer =
  | { type: "yesno"; name: string; probability: number }
  | { type: "choice"; name: string; choice: string; confidence: number }
  | { type: "score"; name: string; score: number; confidence: number };
export const judgeBand = (confidence: number): "act" | "confirm" | "escalate" => (confidence >= 0.8 ? "act" : confidence >= 0.55 ? "confirm" : "escalate");
