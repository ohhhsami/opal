// The contract between the local half (the daemon) and a hatchling's cloud half (the Cloudflare worker).
// Every request carries "Authorization: Bearer <token>". Paths are under /h/<hatchling id>.
import { z } from "zod";
import type { ChannelName } from "./channels.ts";
import { Hatchling } from "./hatchling.ts";

export const CLOUD_ROUTES = {
  provision: "POST /h/:id/provision",   // body Provision. Creates the object and its computer. Idempotent.
  digest: "PUT /h/:id/digest",          // body Digest. What the cloud half may know about the egg.
  state: "GET /h/:id/state",            // -> CloudState
  run: "POST /h/:id/run",               // body { task?: string }. Runs now. -> { run }
  runOf: "GET /h/:id/runs/:run",        // -> CloudRun. How one run went, and its last words once it ended.
  stop: "POST /h/:id/stop",
  inbox: "GET /h/:id/inbox?after=N",    // -> { items: InboxItem[], cursor: number }. The pull is the source of truth.
  ack: "POST /h/:id/ack",               // body InboxAck
  activity: "GET /h/:id/activity?after=N", // -> { entries: ActivityEntry[] }
  library: "GET /h/:id/library",        // -> { files: LibraryFile[] }
  file: "GET /h/:id/files/:key",        // -> the bytes
  approvals: "GET /h/:id/approvals",    // -> { approvals: Approval[] }
  approve: "POST /h/:id/approvals/:approval", // body { decision: "once" | "always" | "deny" }
  terminal: "POST /h/:id/terminal",     // body { command } -> streamed output (text/event-stream)
  screen: "GET /h/:id/screen",          // WebSocket upgrade: the desktop stream. ?control=1 to take over.
  shell: "GET /h/:id/shell",            // WebSocket upgrade: a live terminal. ?cols=&rows=, and ?do=sign-in|sign-out&agent= for those.
  teach: "POST /h/:id/teach",           // body { op: "start" | "stop" }. Records what the owner does in its browser. stop -> { steps: RawStep[] }
  taught: "GET /h/:id/teach",           // -> { recording, steps: RawStep[] }. The steps so far.
  reset: "POST /h/:id/reset",           // rebuild the machine from the base image and the workspace
  remove: "DELETE /h/:id",
  hookAddress: "GET /hooks/:id/:watch", // Signed callback URL for this helper, never the signing key.
  hook: "POST /hook/:id/:watch/:sig", // a webhook. No bearer: :sig is an HMAC of "id/watch" with the cloud token. Body is data, up to 32 KB.
  vaultPut: "PUT /vault/:name",         // body { value, hosts: string[] }. The model never sees the value.
  vaultList: "GET /vault",              // -> { names: { name, hosts }[] }
  keysPut: "PUT /keys",                 // body ModelKeys. The app sends what is in its settings. Null removes one.
  keysList: "GET /keys",                // -> { providers: string[], build: string | null }. Names only, from MODEL_CREDENTIALS; a key never comes back. `build` is which build the worker is.
  nudge: "GET /nudge",                  // WebSocket: a message whenever any inbox grows. Only a nudge.
  linkTunnel: "GET /links/:link/tunnel", // WebSocket: the Mac answers a private link through it, for as long as the link lives. plan/52-private-links.md
  channels: "GET /channels",            // -> ChannelsState: every channel, and which is the main one
  channelAsk: "POST /channels/ask",     // body ChannelAsk. Something Egg on the Mac asks the owner, sent to the main channel with numbered options. -> { sent }
  channelAskDrop: "DELETE /channels/ask/:ask", // it was answered in Egg: its number means nothing now
  channelAnswers: "POST /channels/answers", // -> { answers: ChannelAnswer[] }: what the owner answered in the chat, each given once
  channelMain: "POST /channels/:channel/main", // the owner picks the main channel: where cards go. -> ChannelsState
  channelPut: "PUT /channels/:channel", // body ChannelPut. Checks what the owner typed with the platform and keeps it sealed. -> ChannelState
  channelPair: "POST /channels/:channel/pair", // -> ChannelState with a code, good for ten minutes
  channelDelete: "DELETE /channels/:channel",  // removes the webhook, the token and the paired chat
  channelTake: "POST /channels/:channel/take/:message", // the local half takes a message it was nudged about. -> ChannelTaken
  channelSay: "POST /channels/:channel/say",   // body ChannelSay. The local half's reply, sent to the paired chat.
  channelHook: "POST /channel/:channel", // the platform's webhook. No bearer: each platform signs its calls its own way.
  channelVoice: "GET /channel/:channel/voice/:note", // a voice note on its way out, for a platform that fetches it. No bearer: its name is the key, for ten minutes.
  correspondence: "GET /people/receipts",
  people: "GET /people",                // -> People. Contacts, the owner's name, and the messages waiting for a yes.
  peopleSet: "PUT /people",             // body PeopleSet. -> People
  contactAdd: "POST /people",           // body ContactPut. -> Contact
  contactPut: "PUT /people/:contact",   // body ContactPut. -> Contact
  contactDelete: "DELETE /people/:contact",
  contactInvite: "POST /people/:contact/invite", // -> Contact with an invite, good for seven days
  message: "POST /messages",            // body MessageAsk. A hatchling on the Mac asks to message a contact. -> MessageAsked
  messageDecide: "POST /messages/:message", // body MessageDecide. The owner's answer from the app. -> MessageAsked
  calls: "GET /calls",                  // -> { calls: CallRecord[] }. Phone calls of the last two days, live ones first: plan/40-calls.md
  ring: "POST /calls",                  // body CallRing. A hatchling on the Mac rings the owner. -> CallRung
  sources: "GET /sources",              // -> { sources: SourceState[] }. Sources of app events: plan/41-app-events.md.
  sourcePut: "PUT /sources/:source",    // body SourcePut. Checks the key with the source, points its deliveries here, keeps both sealed. -> SourceState
  sourceDelete: "DELETE /sources/:source", // removes its triggers there, the delivery address and the key
  sourceApps: "GET /sources/:source/apps?q=&all=", // -> { apps: SourceApp[] }. Those with events; with all=1, every app the source signs in to
  sourceApp: "GET /sources/:source/apps/:app", // -> SourceAppDetail: its events, and whether the owner signed in to it
  sourceLink: "POST /sources/:source/apps/:app/link", // -> { url }: the app's sign-in, for the owner's browser
  sourceSignedIn: "GET /sources/:source/signed-in", // -> { apps: SourceApp[] }: the apps the owner signed in to, for actions: plan/43-app-actions.md
  actionsFind: "GET /actions?app=&q=",  // -> { actions: SourceAction[] }: what can be done in an app the owner signed in to, for Opal on the Mac
  actionRun: "POST /actions/:action",   // body { args }. Does it as the owner's account. -> SourceRan. The Mac decides whether Opal may: plan/43-app-actions.md
  wallet: "GET /wallet",                // -> WalletState: plan/44-wallet.md
  walletPut: "POST /wallet",            // body WalletPut. Seals one more card, with its note and limits. -> WalletState
  walletEdit: "PUT /wallet/:card",      // body WalletEdit: a card's note and limits. -> WalletState
  walletDelete: "DELETE /wallet/:card", // forgets one card. Its payments stay listed. -> WalletState
  logins: "GET /logins",                // -> LoginsState: plan/47-logins.md
  loginPut: "PUT /logins/:site",        // body LoginPut. Seals the site's session, replacing the one before. -> LoginsState
  loginDelete: "DELETE /logins/:site",  // forgets a site's session. -> LoginsState
  catalog: "GET /catalog?q=",           // -> { apps: CatalogEntry[] }: Opal's own catalog of apps: plan/58-connections.md
  connections: "GET /connections",      // -> ConnectionsState
  connectionAdd: "POST /connections",   // body ConnectionAdd. -> ConnectionAdded: a sign-in page for the owner's browser, or the state
  connectionKey: "PUT /connections/:slug", // body ConnectionKey: a key listing's fields. -> ConnectionsState
  connectionDelete: "DELETE /connections/:slug", // -> ConnectionsState
  connectBack: "GET /connect/back",     // where an app's sign-in comes back to. No bearer: its state is sealed and lives 10 minutes
  connectClient: "GET /connect/client.json", // Opal's OAuth client metadata document. No bearer
  sourceHook: "POST /source/:source",   // the source's deliveries. No bearer: each source signs its calls its own way.
  sourceBack: "GET /source/:source/back/:app/:sig", // where a sign-in comes back to. No bearer: :sig is an HMAC of "source:<source>/<app>" with the cloud token.
  copyLeave: "DELETE /copy",            // a copy that got a cloud of its own leaves the shared one: its chat apps, its apps and all it kept there go
} as const;

/**
 * A copy of Opal with no cloud of its own keeps its chat apps and apps on the shared worker
 * (plan/50-shared-reach.md). It is known by a key it made itself, sent as its bearer. Its id is that key's digest, so the worker looks nothing up, and the addresses platforms call carry the id: /c/<id>/channel/...
 */
export const COPY_KEY = /^egc_[0-9a-f]{64}$/;
/** Channels that require Opal sign-in on the shared worker. */
export const OWN_CHANNELS: readonly string[] = ["email", "call"];
export const COPY_ID = /^[0-9a-f]{32}$/;
export async function copyId(key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`egg-copy-v1:${key}`)));
  return Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Who answers on a channel: Opal. Its cloud half answers when the local half does not take the message. */
export const PHONE_HATCHLING = "h_first";
/** How long the local half has to take a message before the cloud half answers it. */
export const CHANNEL_TAKE_MS = 5000;
/**
 * Several Macs may run Opal on one cloud. Each names itself on the nudge socket with this header, a UUID it keeps.
 * A chat message goes to one of them, and an answer to a card goes back to the Mac that sent the card (plan/23-channels.md).
 */
export const MAC_HEADER = "x-egg-mac";
/** A copy of Opal's account session, beside its own key, for its helpers' computers on the shared worker. */
export const SESSION_HEADER = "x-egg-session";
export const MAC_ID = /^[0-9a-f-]{36}$/;
/** What a Mac sends on its nudge socket when the owner uses Opal on it: chat messages go to it from then on. */
export const MAC_HERE = "here";
/** What the nudge socket carries. Only a nudge: each is followed by a pull or a take. */
export type Nudge =
  | { type: "inbox"; hatchling: string; seq: number }
  | { type: "approval"; hatchling: string; id: string }
  | { type: "chat"; channel: ChannelName; id: string }
  | { type: "answer" }
  | { type: "people" }
  | { type: "call" }
  /** A helper found a saved session run out: the Mac renews it from its own Chrome. plan/47-logins.md */
  | { type: "login"; site: string }
  /** The owner asked for a private link to Opal: the Mac opens the tunnel that answers it. plan/52-private-links.md */
  | { type: "link"; id: string; until: number };

/** Who answers when a hatchling thinks. Each provider has one agent that runs in the machine. */
export const MODEL_PROVIDERS = ["anthropic", "openai"] as const;
export type ModelProvider = (typeof MODEL_PROVIDERS)[number];
export const CLOUD_AGENTS = ["claude", "codex"] as const;
export type CloudAgent = (typeof CLOUD_AGENTS)[number];
export const AGENT_PROVIDER: Record<CloudAgent, ModelProvider> = { claude: "anthropic", codex: "openai" };
export const PROVIDER_AGENT: Record<ModelProvider, CloudAgent> = { anthropic: "claude", openai: "codex" };
/**
 * The owner's Claude subscription, as the one-year token Anthropic's own `claude setup-token` prints for
 * unattended use of Claude Code. One token serves every hatchling. It is held like a key and only Claude Code uses it.
 */
export const CLAUDE_TOKEN = "claude-token";
export const MODEL_CREDENTIALS = [...MODEL_PROVIDERS, CLAUDE_TOKEN] as const;
export type ModelCredential = (typeof MODEL_CREDENTIALS)[number];
/** What the app's settings hold, by name. They live in the worker, sealed, and never enter a machine. */
export const ModelKeys = z.strictObject({ keys: z.partialRecord(z.enum(MODEL_CREDENTIALS), z.string().min(8).max(4000).nullable()) });
export type ModelKeys = z.infer<typeof ModelKeys>;

/**
 * A live terminal. The page sends keystrokes as binary frames and a resize as text: {"type":"resize","cols","rows"}.
 * The socket opens at once, while the machine wakes. The machine then sends {"type":"ready"} as text, output as
 * binary frames, and {"type":"exit","code"} when the program ends. {"type":"error","text"} if it could not start.
 * A plain one is a shell. The other two run one fixed command: that agent's own sign-in, or its sign-out.
 */
export const SHELL_KINDS = ["shell", "sign-in", "sign-out"] as const;
export type ShellKind = (typeof SHELL_KINDS)[number];

/** `budget` is the owner's Budget setting. Absent or false, nothing is stopped or refused for cost. */
export const Provision = z.strictObject({ hatchling: Hatchling, egg: z.string(), model: z.string().optional(), agent: z.enum(CLOUD_AGENTS).optional(), budget: z.boolean().optional() });
export type Provision = z.infer<typeof Provision>;

export type CloudState = {
  operationReceipts?: boolean;
  hatchling: string;
  status: "asleep" | "waking" | "idle" | "running" | "waiting-approval" | "over-budget" | "error";
  nextRun: string | null;
  lastRun: { id: string; at: string; outcome: string; tokens: number } | null;
  inboxSeq: number;
  ackedSeq: number;
  budget: { tokensToday: number; runsToday: number; tokensPerRun: number; runsPerDay: number };
  /**
   * `signedIn`: agents the owner signed in to inside this machine. `thinksWith`: what its next run will use, and how
   * it pays: a sign-in on this machine, the subscription token that serves every hatchling, or a key.
   */
  machine: { exists: boolean; snapshotAt: string | null; workspaceBackupAt: string | null; signedIn?: CloudAgent[]; thinksWith?: { agent: CloudAgent; by: "sign-in" | "token" | "key" | "nothing" } };
};

/** One run as the local half reads it. `answer` is the agent's last words; `outcome` starts with "done" when it finished. */
export type CloudRun = { id: string; status: "starting" | "running" | "finishing" | "done"; outcome: string | null; answer: string | null; endedAt: string | null };

export type ActivityEntry = { seq: number; at: string; run: string | null; kind: "command" | "visit" | "file" | "model" | "approval" | "note" | "error"; text: string };
export type LibraryFile = { local?: boolean; id?: string; key: string; name: string; size: number; at: string; mime?: string };
export type Approval = { id: string; at: string; run: string; action: string; detail: string; expiresAt: string; status: "waiting" | "once" | "always" | "deny" | "expired"; remark?: string; /** Once or Deny only: a payment. */ onceOnly?: true };
/** The action a run names when the owner must use its screen (a CAPTCHA, a sign-in). The app answers it with Open screen, then Done or Not done. */
export const TAKE_OVER = "Take over screen";
export const takesOver = (a: Pick<Approval, "action">): boolean => a.action.trim().toLowerCase().startsWith(TAKE_OVER.toLowerCase());
/** One answer on a cloud approval card. */
export type ApprovalAnswer = { decision: "once" | "always" | "deny"; label: string };
/**
 * The answers a cloud approval card takes, the yes first: the order of their numbers in a chat. Opal's card and the
 * chat both read them here, so they offer the same ones in the same words (plan/23-channels.md).
 */
export function approvalAnswers(a: Pick<Approval, "action" | "onceOnly">): ApprovalAnswer[] {
  if (takesOver(a)) return [{ decision: "once", label: "Done" }, { decision: "deny", label: "Not done" }];
  const once: ApprovalAnswer = { decision: "once", label: "Once" };
  const deny: ApprovalAnswer = { decision: "deny", label: "Deny" };
  return a.onceOnly ? [once, deny] : [once, { decision: "always", label: "Always" }, deny];
}
