// One helper writes in the public world once a day (plan/49-world-posts.md): it reads what is there, drafts a post
// or a reply, and the draft waits for the owner's yes. Kept here: which helper, what to leave out, when the offer
// was put off, and how far today got. What was posted is asked of the network each time.
import { assistantName, type Hatchling, iso, levelOf, type Proposal } from "@egg/schema";
import { postLine, WORLD_POSTS, type WorldPostList, type WorldPostMine, type WorldPostPut, type WorldPostPutResult, type WorldPostsView } from "@egg/schema/world-posts";
export type { WorldPostsView };
import { budgetOn } from "../config.ts";
import { NetworkError } from "../publish/network.ts";
import type { Services } from "../services.ts";
import { type Draft, draftPost } from "./post-draft.ts";

const KEY = "world-posts";
const HOUR_MS = 3600_000;
/** An offer put off comes back after this long. */
export const OFFER_REST_MS = 30 * 24 * HOUR_MS;
/** The day's work starts from this hour on the Mac. */
const FROM_HOUR = 9;
const TRIES = 3;

type State = {
  helper: string | null;
  /** The owner turned it off: nothing is offered again, the way back is the button. */
  off: boolean;
  without: string[];
  dismissedAt: string | null;
  /** The local day a draft was last finished on: a card raised, or nothing chosen. */
  day: string | null;
  /** The card that waits now. */
  card: string | null;
  tryDay: string | null;
  tries: number;
  triedAt: string | null;
};
const EMPTY: State = { helper: null, off: false, without: [], dismissedAt: null, day: null, card: null, tryDay: null, tries: 0, triedAt: null };

/** What a card carries: the draft, and the name it goes up under. */
export type PostCard = Draft & { by: string };

const NONE: WorldPostMine = { posts: [], replies: [] };

export class WorldPosts {
  private s: Services;
  private busy = false;
  constructor(services: Services) { this.s = services; }

  private state(): State {
    try { return { ...EMPTY, ...(JSON.parse(this.s.egg.db.meta(KEY) ?? "{}") as Partial<State>) }; } catch { return { ...EMPTY }; }
  }
  private save(next: Partial<State>): State {
    const state = { ...this.state(), ...next };
    this.s.egg.db.setMeta(KEY, JSON.stringify(state));
    return state;
  }
  private changed(): void { this.s.egg.stream.emit({ type: "world-posts" }); }

  /** Helpers that may write: any but Opal. */
  private helpers(): Hatchling[] { return Object.values(this.s.egg.definition.hatchlings).filter((h) => h.kind !== "first" && levelOf(h, "post") !== "never"); }
  /** The chosen helper, while it is still here. */
  private helper(state = this.state()): Hatchling | undefined { return this.helpers().find((h) => h.id === state.helper); }

  async view(now = new Date()): Promise<WorldPostsView> {
    const state = this.state();
    const helpers = this.helpers();
    const helper = this.helper(state);
    const signedIn = !!this.s.network.account;
    const rested = !state.dismissedAt || now.getTime() - new Date(state.dismissedAt).getTime() >= OFFER_REST_MS;
    const waiting = state.card && this.s.proposals.get(state.card)?.status === "waiting" ? state.card : null;
    const posted = signedIn && (helper || state.day) ? await this.s.network.call<WorldPostMine>("GET", "/world/posts?mine=1").catch(() => NONE) : NONE;
    return { offer: signedIn && helpers.length > 0 && !helper && !state.off && rested, helper: helper?.id ?? null, helpers: helpers.map((h) => h.id), without: state.without, waiting, posted };
  }

  /** The owner chooses a helper, turns it off, puts the offer off, or says what to leave out. Never what to write. */
  async set(b: { helper?: unknown; dismiss?: unknown; without?: unknown }, now = new Date()): Promise<WorldPostsView> {
    if (b.dismiss) this.save({ dismissedAt: now.toISOString() });
    if (Array.isArray(b.without)) this.save({ without: leaveOut([], b.without) });
    if (b.helper === null) {
      const { card } = this.state();
      this.save({ helper: null, off: true, card: null });
      if (card) await this.s.proposals.withdraw(card).catch(() => undefined);
    } else if (b.helper !== undefined) {
      const h = this.helpers().find((x) => x.id === b.helper);
      if (!h) throw new Error("No such helper");
      if (!this.s.network.account) throw new Error("Sign in first");
      const first = this.state().helper !== h.id;
      this.save({ helper: h.id, off: false, dismissedAt: null });
      // The first day starts now, whatever the hour.
      if (first && this.state().day !== iso(now)) void this.look(now).catch(() => undefined);
    }
    this.changed();
    return this.view(now);
  }

  /** Whether today's work should start now. A day that failed is tried again an hour later, three times at most. */
  due(now = new Date()): boolean {
    const state = this.state();
    if (this.busy || !this.helper(state) || !this.s.network.account) return false;
    const today = iso(now);
    if (state.day === today || now.getHours() < FROM_HOUR) return false;
    if (state.tryDay === today && (state.tries >= TRIES || now.getTime() - new Date(state.triedAt ?? 0).getTime() < HOUR_MS)) return false;
    return true;
  }

  /** The day: yesterday's card is taken back, the world is read, the helper drafts, and a card is raised. */
  async look(now = new Date()): Promise<Proposal | null> {
    const h = this.helper();
    const account = this.s.network.account;
    if (this.busy || !h || !account) return null;
    this.busy = true;
    try {
      const today = iso(now);
      const before = this.state();
      this.save({ tryDay: today, tries: before.tryDay === today ? before.tries + 1 : 1, triedAt: now.toISOString() });
      if (before.card) { await this.s.proposals.withdraw(before.card).catch(() => undefined); this.save({ card: null }); }

      const [{ posts }, mine] = await Promise.all([
        this.s.network.call<WorldPostList>("GET", "/world/posts", undefined, false),
        this.s.network.call<WorldPostMine>("GET", "/world/posts?mine=1"),
      ]);
      // The account wrote today already, from here or another workspace: the network would refuse a second.
      const utc = now.toISOString().slice(0, 10);
      if ([...mine.posts, ...mine.replies].some((p) => p.at.slice(0, 10) === utc)) { this.save({ day: today }); return null; }

      const own = new Set(mine.posts.map((p) => p.id));
      const by = postLine(assistantName(h), WORLD_POSTS.name) || "Helper";
      const draft = await draftPost(this.s, {
        by, today, without: before.without, names: [account.name],
        budget: budgetOn(this.s.settings) ? h.budget.tokensPerRun : Number.POSITIVE_INFINITY,
        seen: posts.filter((p) => !own.has(p.id)).slice(0, WORLD_POSTS.list),
        mine: mine.posts.slice(0, 20).map((p) => p.title),
      });
      // The helper may have been changed or turned off while it wrote.
      if (this.state().helper !== h.id) return null;
      this.save({ day: today });
      if (!draft) return null;
      const payload: PostCard = { ...draft, by };
      const card = this.s.proposals.create({
        hatchling: h.id, kind: "world-post", payload,
        title: draft.kind === "post" ? draft.title : `Reply to "${draft.to.title}"`.slice(0, 120),
        why: draft.kind === "post" ? `${draft.form[0]!.toUpperCase()}${draft.form.slice(1)} for the world` : `To ${draft.to.by}, in the world`,
      });
      this.save({ card: card.id });
      return card;
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  /**
   * The owner said yes: it goes up as it stands. A refusal by the network is thrown in its words. `again` when the
   * network could not be reached or the owner is signed out, so the card stays.
   */
  async send(p: Proposal): Promise<void> {
    const d = p.payload as PostCard;
    const put: WorldPostPut = d.kind === "post" ? { by: d.by, form: d.form, title: d.title, body: d.body, topics: d.topics } : { by: d.by, to: d.to.id, body: d.body };
    try {
      await this.s.network.call<WorldPostPutResult>("POST", "/world/posts", put);
    } catch (e) {
      if (e instanceof NetworkError && e.status === 401) throw Object.assign(new Error("Sign in to the network first"), { again: true });
      if (e instanceof NetworkError && e.status < 500) throw e;
      throw Object.assign(new Error("The world did not answer. Try again"), { again: true });
    }
  }

  /** The card was answered. What the owner wrote on it is something to leave out from now on, never words to act on. */
  answered(p: Proposal, comment?: string): void {
    const state = this.state();
    const entry = postLine(comment, WORLD_POSTS.withoutEntry);
    this.save({ ...(state.card === p.id ? { card: null } : {}), ...(entry ? { without: leaveOut(state.without, [entry]) } : {}) });
    this.changed();
  }

  /** Takes down what the helper put up. */
  async remove(id: string): Promise<{ ok: true }> {
    await this.s.network.call("DELETE", `/world/posts?id=${encodeURIComponent(id)}`);
    this.changed();
    return { ok: true };
  }
}

/** The leave-out list with more added: short single lines, none twice, the newest kept when it is full. */
export function leaveOut(have: string[], more: unknown[]): string[] {
  const out: string[] = [];
  for (const raw of [...have, ...more]) {
    const entry = postLine(raw, WORLD_POSTS.withoutEntry);
    if (entry && !out.some((x) => x.toLowerCase() === entry.toLowerCase())) out.push(entry);
  }
  return out.slice(-WORLD_POSTS.without);
}
