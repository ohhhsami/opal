// The page tools: the drawer's function tools. Pure data, safe to import from Node.
import { ARRANGEMENTS, PICTURE_STYLES } from "@egg/schema";
import type { FunctionTool } from "./contract.ts";
import { CONTENT, DRAWER_CARD_KINDS, QUERY, SIDES, type Json, list, obj, optList, optPick, optStr, pick, str } from "./tool-schema.ts";

export { DRAWER_CARD_KINDS, SIDES, QUERY_OPS, CARD_LAYOUTS, type DrawerCardKind } from "./tool-schema.ts";
export { toCard, toContent, toQuery, type CardDraft } from "./to-card.ts";

const tool = (name: string, description: string, properties: Record<string, Json>): FunctionTool => ({
  type: "function",
  name,
  description,
  parameters: obj(properties),
  strict: true,
});

const cardId = str("A card id from the canvas.");
const ref = str("A reference from find or from the context, like a field or record ref.");

export const CANVAS_TOOLS: FunctionTool[] = [
  tool("add_card", "Put one card on the canvas. The page places and sizes it.", {
    kind: pick(DRAWER_CARD_KINDS, "note: short text. table and chart: data by query. diagram: Mermaid. image. view: a live view. embed: HTML."),
    content: CONTENT,
    topic: optStr("The subject this card belongs to, in one to three words, like Sleep or Meal plan. Cards on one topic sit together under that heading; a new topic starts a new section. Reuse the exact words for the same subject."),
    next_to: optStr("Card id to place it beside."),
    side: optPick(SIDES, "Which side of next_to."),
  }),
  tool("picture", "Put a picture on the canvas, for what words, icons and colour cannot show. Returns at once; the card fills when the picture is ready.", {
    find: optStr("Words for a real thing to search for: a place, a product, an artwork, a brand's logo. Null to make one instead."),
    make: optStr("What to make, when it does not exist yet: a new logo, an identity, a character, a scene of a story. Subject, mood and setting. Quote a name to set it in a logo."),
    style: optPick(PICTURE_STYLES, "How it is made, or logo to find a brand's own logo."),
    title: optStr("A few words."),
    caption: optStr("A few words under the picture, or null."),
    topic: optStr("The subject it belongs to, in one to three words, as for add_card."),
    next_to: optStr("Card id to place it beside."),
    side: optPick(SIDES, "Which side of next_to."),
  }),
  tool("update_card", "Change a card's content. Null fields stay as they are.", { id: cardId, content: CONTENT }),
  tool("connect", "Draw a link between two cards.", { from: cardId, to: cardId, label: optStr("A word or two on the link.") }),
  tool("move_card", "Move a card beside another.", { id: cardId, next_to: cardId, side: pick(SIDES, "Which side of next_to.") }),
  tool("remove_card", "Take a card off the canvas.", { id: cardId }),
  tool("arrange", "Lay the canvas out with a template.", {
    template: pick(ARRANGEMENTS, "answer: one card. plan: sitemap, modules, samples, approve. impact: changes, breaks, your call. review: verdict and points per subject. compare: columns. timeline: lanes. interview: one question at a time."),
  }),
  tool("undo", "Undo the last canvas change.", {}),
];

export const APP_TOOLS: FunctionTool[] = [
  tool("open", "Show an existing canvas card, page, view or record. When the owner asks where a canvas delivery is, open its card.", { target: str("A canvas card id or exact title, or a page, view or record id or name.") }),
  tool("find", "Find things on screen or in the workspace by text. Returns refs.", { text: str("What to look for.") }),
  tool("read", "Read records from the workspace.", { query: QUERY }),
  tool("fill_field", "Set one field's value.", { ref, value: { type: ["string", "number", "boolean", "null"], description: "The new value. Null clears it." } }),
  tool("select_option", "Choose an option in a select field.", { ref, value: str("The option's name or id.") }),
];

export const HANDOFF_TOOLS: FunctionTool[] = [
  tool("app_status", "Confirm connections and corrections directly from Opal’s Apps. Saved website sign-ins count as connected. This checks access without reading app contents or restarting pending work.", {
    name: optStr("App name or website, or null for all public app labels."),
  }),
  tool("ask_thinker", "Send app work and lookups once, such as checking email through Gmail when it’s the only connected mailbox. A pending receipt means the answer will arrive separately. Also use for research, building, tracking, plans, memory and recurring help. The thinker plans, asks once and builds.", {
    task: str("The need, in the user's own words, in one or two sentences. Never add a guessed mail provider."),
    refs: optList({ type: "string" }, "Ids of the cards, pages or records it concerns."),
    hatchling: optStr("The id of the helper to hand it to, when the user is talking with another one. Null for the one they are talking with now."),
    goal: { type: ["boolean", "null"], description: "True when the user sets it as a goal: something to keep at, another way each try, until it is reached (\"my goal is\", \"keep at it until\", \"don't stop until\")." },
  }),
  tool("offer_handoff", "When the current helper hears a request clearly meant for a different job, offer a spoken switch. Use this tool alone before starting any work.", {
    target: str("Existing best-fit helper id, or h_first for Opal when there is no clear specialist."),
    request: str("The owner’s complete request in their own words, with details needed to carry it out."),
    refs: optList({ type: "string" }, "Relevant page, record or card ids."),
    goal: { type: ["boolean", "null"], description: "True for an explicit ongoing goal." },
  }),
  tool("answer_handoff", "After a spoken handoff offer call this alone on the next user turn. The page checks what the owner actually said and passes the saved request on acceptance.", {}),
  tool("give_floor", "Turn to another helper when the user calls it by name or asks to talk to it. It then says what it was waiting to say and shows what it wanted to show, and the user's next turns go to it.", { hatchling: str("The helper's id, or its name.") }),
  tool("promote_card", "Turn a card into part of the app.", { id: cardId, target: str("\"page\" for a new page, or a dashboard page id to add it there.") }),
  tool("ask_user", "Ask the user a question as a choice card.", {
    question: str("One short question."),
    options: list({ type: "string" }, "Two to five short options."),
    several: { type: ["boolean", "null"], description: "True when more than one option can apply, so the user may pick several. The user can always type their own answer." },
  }),
];

export const PAGE_TOOLS: FunctionTool[] = [...CANVAS_TOOLS, ...APP_TOOLS, ...HANDOFF_TOOLS];
export const PAGE_TOOL_NAMES: string[] = PAGE_TOOLS.map((t) => t.name);
