// Creatures made in this egg (plan/37-creatures.md). A hatchling writes one; it waits on the turntable as a draft
// until the owner keeps it. A hatchling's body is kept in the definition as creatures/<id>.json, through the gate;
// the owner's own figure is kept on the network, where the world draws it. Until Keep nothing is anyone's.
import { clampCreature, CREATURE_ID, CREATURE_LIMITS, type CreatureDoc, type CreatureDraft, creatureThumbnailOf, type Hatchling, newCreatureId, serialise } from "@egg/schema";
import { describeCreature, inspectCreature } from "@egg/shell/creature-check";
import type { Services } from "../services.ts";

export type Written = { draft: CreatureDraft; text: string };
const DRAFTS_KEPT = 12;

export class Creatures {
  private readonly drafts = new Map<string, CreatureDraft>();
  private readonly s: Services;
  constructor(s: Services) { this.s = s; }

  private get egg() { return this.s.egg; }
  list(): CreatureDoc[] { return Object.values(this.egg.definition.creatures); }
  pending(): CreatureDraft[] { return [...this.drafts.values()]; }

  /** Clamps, looks, and puts it on the turntable. Writing the same draft again replaces it in front of the owner. */
  write(raw: unknown, whose: { for: "hatchling" | "me"; hatchling?: string; draft?: string; keepId?: string }): Written {
    const { doc, fixed } = clampCreature(raw);
    delete doc.thumbnail; // Each revision gets its own portrait when kept.
    const seen = safe(() => inspectCreature(doc));
    const id = whose.draft && this.drafts.has(whose.draft) ? whose.draft : newCreatureId();
    // Changing a kept one keeps its id, so Keep writes over it.
    const keepId = whose.keepId && CREATURE_ID.test(whose.keepId) ? whose.keepId : this.drafts.get(id)?.doc.id;
    const draft: CreatureDraft = { id, doc: { ...doc, id: keepId && CREATURE_ID.test(keepId) ? keepId : "" }, for: whose.for, ...(whose.hatchling ? { hatchling: whose.hatchling } : {}), fixed, seen, at: new Date().toISOString() };
    this.drafts.delete(id);
    this.drafts.set(id, draft);
    while (this.drafts.size > DRAFTS_KEPT) this.drafts.delete(this.drafts.keys().next().value!);
    this.egg.stream.emit({ type: "creature.draft", draft });
    const said = safe(() => [describeCreature(doc)]).join(" ");
    const text = [
      `On the turntable as draft ${id}, "${doc.name || "unnamed"}", waiting for the owner to press Keep.`,
      said,
      fixed.length ? `The clamp changed:\n${fixed.slice(0, 30).map((f) => `- ${f}`).join("\n")}` : "",
      seen.length ? `Looking at it:\n${seen.slice(0, 20).map((f) => `- ${f}`).join("\n")}` : "Looking at it: nothing wrong.",
    ].filter(Boolean).join("\n");
    return { draft, text };
  }

  drop(id: string): void {
    if (this.drafts.delete(id)) this.egg.stream.emit({ type: "creature.draft.drop", id });
  }

  /** Keeps a draft: a hatchling's body in the egg, the owner's figure on the network. Returns the reference. */
  async keep(id: string, preview: { thumbnail?: unknown; at?: string } = {}): Promise<string> {
    const draft = this.drafts.get(id);
    if (!draft) throw new Error("It is no longer on the turntable");
    if (preview.at && draft.at !== preview.at) throw new Error("The body changed. Keep it again.");
    const thumbnail = creatureThumbnailOf(preview.thumbnail);
    const doc = thumbnail ? { ...draft.doc, thumbnail } : draft.doc;
    const ref = draft.for === "me" ? await this.wear(doc) : await this.give(doc, draft.hatchling);
    this.drop(id);
    return ref;
  }

  /** Kept in the egg, and worn by the hatchling when one is named. */
  async give(doc: CreatureDoc, hatchlingId?: string): Promise<string> {
    const kept = this.egg.definition.creatures;
    const id = doc.id && CREATURE_ID.test(doc.id) ? doc.id : newCreatureId();
    if (!kept[id] && Object.keys(kept).length >= CREATURE_LIMITS.owned) throw new Error(`Up to ${CREATURE_LIMITS.owned} creatures. Remove one first`);
    const { thumbnail, ...body } = clampCreature(doc).doc;
    const document = { ...body, id };
    if (serialise(document).length > CREATURE_LIMITS.bytes) throw new Error("Too large to keep");
    const text = serialise(thumbnail ? { ...document, thumbnail } : document);
    const h: Hatchling | undefined = hatchlingId ? this.egg.definition.hatchlings[hatchlingId] : undefined;
    const ref = `own:${id}`;
    const changes = [{ path: `creatures/${id}.json`, content: text }];
    if (h) changes.push({ path: `hatchlings/${h.id}.json`, content: serialise({ ...h, species: ref }) });
    await this.egg.store.userEdit(changes, h ? `Give ${h.name ?? "the hatchling"} a body of its own` : `Keep ${doc.name || "a creature"}`);
    return ref;
  }

  /** The owner's figure in the world: kept on their account and worn there. */
  async wear(doc: CreatureDoc): Promise<string> {
    if (!this.s.network.url) throw new Error("No cloud is set up");
    if (!this.s.network.account) throw new Error("Sign in first, from Share");
    const body = { doc: { ...doc, ...(doc.id ? {} : { id: undefined }) } };
    const out = doc.id
      ? await this.s.network.call<{ doc: CreatureDoc }>("PUT", `/figures/${doc.id}`, body).catch(() => this.s.network.call<{ doc: CreatureDoc }>("POST", "/figures", body))
      : await this.s.network.call<{ doc: CreatureDoc }>("POST", "/figures", body);
    const ref = `own:${out.doc.id}`;
    await this.s.network.call("PUT", "/figures/look", { look: ref }).catch(() => undefined);
    return ref;
  }

  async setOpen(id: string, open: boolean): Promise<void> {
    const doc = this.egg.definition.creatures[id];
    if (!doc) throw new Error("No such creature");
    await this.egg.store.userEdit([{ path: `creatures/${id}.json`, content: serialise({ ...doc, open }) }], `${open ? "Open" : "Close"} ${doc.name || "a creature"}`);
  }

  /** Removes a kept one. A hatchling that was it goes back to the creature its id gives it. */
  async remove(id: string): Promise<void> {
    const doc = this.egg.definition.creatures[id];
    if (!doc) throw new Error("No such creature");
    const wearing = Object.values(this.egg.definition.hatchlings).filter((h) => h.species === `own:${id}`);
    await this.egg.store.userEdit([
      { path: `creatures/${id}.json`, content: null },
      ...wearing.map((h) => { const { species: _was, ...rest } = h; return { path: `hatchlings/${h.id}.json`, content: serialise(rest) }; }),
    ], `Remove ${doc.name || "a creature"}`);
  }
}

function safe(fn: () => string[]): string[] {
  try { return fn().filter(Boolean); } catch { return []; }
}
