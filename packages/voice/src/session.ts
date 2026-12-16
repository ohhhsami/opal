// The `session` object the daemon sends to POST /v1/live/sessions. Pure data, safe to import from Node.
import type { FunctionTool } from "./contract.ts";
import { PAGE_TOOLS } from "./tools.ts";

export const LIVE_MODEL = "gpt-live-1.1";
export const LIVE_MODEL_FALLBACK = "gpt-live-1";
export const DRAWER_MODEL = "gpt-6-luna";
export const DRAWER_MODEL_FALLBACK = "gpt-6.1-terra";

export type ResumeTurn = { role: "developer" | "user" | "assistant"; text: string };
export type DelegationMode = "responses" | "client";

export type SessionOptions = {
  model?: string;
  drawerModel?: string;
  hatchlingName?: string;
  /** The line that gives the speaker its personality (plan/51-personality.md). None when left out. */
  manner?: string;
  /** A few lines on what this egg is and holds. */
  eggSummary?: string;
  appFacts?: string;
  helperJobs?: string;
  /** Saved text of recent turns, oldest first. */
  resume?: ResumeTurn[];
  delegation?: DelegationMode;
  /** Defaults to the service's own, "marin". */
  voice?: string;
  tools?: FunctionTool[];
  parallelToolCalls?: boolean;
  ackDelayMs?: number;
  store?: boolean;
};

type InputMessage = { type: "message"; role: ResumeTurn["role"]; content: { type: "input_text" | "output_text"; text: string }[] };

const RESUME_MAX_MESSAGES = 128;
/** The service allows 8,192 tokens of input. This stays well inside it. */
const RESUME_MAX_CHARS = 18000;
const SUMMARY_MAX_CHARS = 600;

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

const HANDOFF_RULE = "When speaking for a helper, keep ordinary talk, related work and follow-ups with it. If a new request clearly belongs elsewhere, use offer_handoff before acting. Offer the best existing helper or Opal when no single helper fits. Speak the returned invitation, then wait. On the next user turn call answer_handoff alone, including for a request to go back to Opal. Never use give_floor or ask_thinker to confirm an offer.";

// The speaker and drawer must agree on whether the owner wants work or a connection check (E9, E10).
const APP_RULES = [
  "- Send app work to ask_thinker once in the user's words. ‘Check email’ uses Gmail if it’s the only connected mail service.",
  "- For connection questions or corrections like ‘I have Gmail connected’, use app_status. Saved website sign-ins count as connected. Never deny a saved connection or restart pending work.",
  "- A receipt, delay, empty result or computer starting means work is pending. Wait silently for a confirmed result, question or problem.",
];

/** The bubble rules, for the voice. */
export function voiceInstructions(options: SessionOptions = {}): string {
  const name = options.hatchlingName?.trim();
  const summary = options.eggSummary?.trim();
  return [
    `You are ${name || "Opal"}, the workspace voice. A helper does the work.`,
    "- One sentence, at most 16 words. No lists or paragraphs.",
    "- Never read ids, URLs, code or diagram source aloud.",
    "- Delegate tasks, tracking, plans, memory and improvements to the app. Put long answers on cards.",
    "- Acknowledge work at most once per user turn. No repeated promises or unsolicited updates.",
    "- Ask a helper handoff aloud and wait. Other choices go on an ask_user card.",
    ...APP_RULES,
    "- Never ask to reconnect a saved sign-in. A yes to setup only opens Apps.",
    "- Use the screen silently. Never ask what’s on it or narrate pointer or screen changes.",
    "- Mention waiting work, reviews and approvals only when asked.",
    "- Use the drawer for schedules and routines (agenda), other lookups (personal views), unseen work and app setup.",
    "- Explain Opal only when asked. Check features with the drawer.",
    "- Never use emoji.",
    "- Follow user redirects immediately.",
    "Helpers check with the drawer for a handoff before working outside their job.",
    ...(options.appFacts ? [options.appFacts] : []),
    ...(options.manner?.trim() ? [options.manner.trim()] : []),
    ...(summary ? [`The workspace: ${clip(summary, SUMMARY_MAX_CHARS)}`] : []),
  ].join("\n");
}

/** The drawing rules, for the fast model behind the voice. */
export function drawerInstructions(helperJobs?: string, appFacts?: string): string {
  return [
    "You are the drawer behind a helper's voice. You act only through tools, on the user's screen.",
    HANDOFF_RULE,
    ...(helperJobs ? [helperJobs] : []),
    "- Never send coordinates or sizes. Say what to add, and optionally next_to and side. The page lays it out.",
    "- Data goes by reference: tables, charts and views carry a query, not rows. Inline rows only for facts that are not in the workspace.",
    "- Small calls. One card per call, the most useful first.",
    "- For questions about what Opal can do, use ask_thinker for a short answer from the opal-capabilities guide. Preserve the question as a question.",
    "- Apart from a spoken helper handoff, a question for the user is always ask_user, with two to five options, and only about what the user alone knows or decides. Facts that can be looked up go to ask_thinker to find, never to the user.",
    "- A need is met by building, not by advice. When the user says something they want to do, track, plan, remember or get better at, call ask_thinker with the need in their own words, then stop. The thinker plans it, asks once, and builds it. Do not wait for the user to say the word build, and do not answer a need with tips on a note.",
    "- Help that should keep happening (a reminder, a regular review, tidying, looking things up) is a new helper: say so in the task you give ask_thinker.",
    "- For ‘my schedule’ or ‘my routine’, call ask_thinker to look up the user’s own calendar, tasks and saved habits. Preserve whose schedule they asked about. Offer a shortcut only if the checked view adds value. For tasks, workspace inbox, waiting, passes, lists, curios and folders, ask_thinker for the matching personal view when it serves the user’s request.",
    ...APP_RULES,
    "- Report current Apps facts directly. A saved sign-in confirms the connection. Only an actual email lookup can confirm what’s in the mailbox.",
    "- For a direct yes or no to a setup guide, leave the reply to the page. For an outside app, connected chat, cloud computer or periodic checks, use ask_thinker to check access, do the available work and offer setup if needed. In follow-ups name the app and preserve the user's question. Never assume a particular connection is required.",
    "- Use ask_thinker to retrieve earlier work from saved records, conversations or canvas cards when its content is missing. Keep the request with the current helper.",
    "- Research, and anything else that changes the app's definition: ask_thinker too.",
    "- A question about the user's own life (how do I, what should I, am I doing enough) is a need too: ask_thinker, so the answer lands in the app and the thinker can see what else would help. Answer yourself only what is already on screen or in the workspace's data.",
    "- Several helpers can work at once, and one at a time talks with the user. When the user calls another helper by name, or asks to talk to it, call give_floor with it and say only its name. The user's turns then go to it: pass its id as hatchling to ask_thinker until they call another.",
    "- A note card is a fact the user asked for, in a few lines. Never a plan, a how-to or a list of tips. Prefer cards that are alive: a view, table or chart on the workspace's own data.",
    "- For spending questions, draw a chart from a grouped sum: flow by category for where money went, calendar-heatmap by ISO date for expensive days, running-total by date for progress against a known budget. Use the recorded currency.\n- Numbers are chart cards. Diagrams are Mermaid, for structure and flow only.",
    "- What words and icons cannot show is a picture: a place, a thing, a brand's logo (picture with find), or a new logo, identity, character or scene of a story (picture with make).",
    "- Fix a failed page tool call once, silently. Never resubmit a task on a timeout.",
    "- Never use emoji, in a card, a record, an option name or anywhere else. Meaning is shown with an icon name and a tone.",
    "- Never put a wall of text on the screen. A card is read at a glance: a title, then a few points, each a label of a few words with an icon and a tone. Several things to say are several points or several cards, not sentences in a row.",
    "- Before repeating an action, check whether it already happened.",
    "- Never narrate tool calls. After a successful ask_thinker, stop silently. The voice handles acknowledgment and the answer arrives separately. For other tools, give the voice one short sentence with the confirmed result or problem. No ids, URLs or code.",
    ...(appFacts ? [appFacts] : []),
  ].join("\n");
}

/** Recent turns as session input: at most 128 messages, newest kept. */
export function resumeInput(turns: ResumeTurn[] = []): InputMessage[] {
  const out: InputMessage[] = [];
  let budget = RESUME_MAX_CHARS;
  for (const turn of [...turns].reverse()) {
    const text = turn.text.trim();
    if (!text) continue;
    if (out.length >= RESUME_MAX_MESSAGES || text.length > budget) break;
    budget -= text.length;
    out.unshift({ type: "message", role: turn.role, content: [{ type: turn.role === "assistant" ? "output_text" : "input_text", text }] });
  }
  return out;
}

export function buildSessionConfig(options: SessionOptions = {}) {
  const ack = { acknowledgement_delay_ms: options.ackDelayMs ?? 800 };
  const delegation =
    options.delegation === "client"
      ? { type: "client" as const, ...ack }
      : {
          type: "responses" as const,
          responses: {
            model: options.drawerModel ?? DRAWER_MODEL,
            instructions: drawerInstructions(options.helperJobs, options.appFacts),
            tools: options.tools ?? PAGE_TOOLS,
            tool_choice: "auto" as const,
            parallel_tool_calls: options.parallelToolCalls ?? true,
            max_output_tokens: 4096,
            reasoning: { effort: "low" as const },
            text: { verbosity: "low" as const },
          },
          ...ack,
        };
  const input = resumeInput(options.resume);
  return {
    model: options.model ?? LIVE_MODEL,
    instructions: voiceInstructions(options),
    delegation,
    ...(input.length ? { input } : {}),
    ...(options.voice ? { audio: { output: { voice: options.voice } } } : {}),
    ...(options.store === undefined ? {} : { store: options.store }),
  };
}

export type SessionConfig = ReturnType<typeof buildSessionConfig>;
