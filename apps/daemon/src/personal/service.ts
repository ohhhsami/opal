import { workspaceHasCreations } from "../publish/sources.ts";
import { Curios } from "./curios.ts";
import { randomUUID } from "node:crypto";
import { Excerpts } from "./excerpts.ts";
import { mailRows } from "./correspondence.ts";
import { places, scopeAllows, type PersonalPlace, type PersonalRow, type WorkspaceSummary } from "@egg/schema";
import { applyOps } from "../data/ops.ts";
import { HttpError } from "../http/router.ts";
import type { Services } from "../services.ts";
import { Catalog } from "./folders.ts";
import { WorkspaceIndex, signature } from "./index.ts";
import { inbox, type Message } from "./mail.ts";
import { syncRailApprovals, pendingRail } from "./rail-approval.ts";
import { checkedTasks, clearChecked, keepChecked, previousValue, uncheck } from "./checked.ts";
import { range, instant, type Window } from "./time.ts";

export class PersonalWorkspace {
  readonly curios: Curios;
  readonly index: WorkspaceIndex;
  readonly catalog: Catalog;
  private s: Services;
  private reader: Excerpts;
  private timer?: ReturnType<typeof setInterval>;
  private off?: () => void;
  private railTimer?: ReturnType<typeof setTimeout>;
  private pending?: ReturnType<typeof setTimeout>;
  constructor(s: Services) {
    this.s = s;
    this.curios = new Curios(s);
    this.reader = new Excerpts(s);
    this.index = new WorkspaceIndex(s.egg);
    this.catalog = new Catalog(this.index, () => (s.network?.account ? JSON.stringify([s.network.url, s.network.account.id]) : null));
  }
  start() {
    this.off = this.s.egg.stream.subscribe((e) => {
      if (e.type === "personal" && !this.railTimer) {
        this.railTimer = setTimeout(() => {
          this.railTimer = undefined;
          try {
            if (this.index.db.get("SELECT 1 FROM personal_state WHERE facet='view-request' LIMIT 1") ||
              this.s.proposals.list("waiting").some(p => p.kind === "rail-view"))
              syncRailApprovals(this.s, this.summary(range(Intl.DateTimeFormat().resolvedOptions().timeZone)));
          } catch (e) { console.error("Checking rail approvals", e); }
        }, 100);
        this.railTimer.unref();
      }
      if (e.type === "definition" || e.type === "data") this.schedule();
    });
    this.schedule();
    void this.curios.refresh();
    void this.reader.tick();
    this.timer = setInterval(() => {
      void this.curios.refresh();
      void this.reader.tick();
    }, 60000);
    this.timer.unref();
  }
  async stop() {
    this.off?.();
    clearTimeout(this.railTimer);
    clearTimeout(this.pending);
    clearInterval(this.timer);
    await Promise.all([this.reader.stop(), this.curios.stop()]);
  }
  private schedule() {
    if (this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      try {
        this.reconcile();
        this.tell();
      } catch (e) {
        console.error("Workspace collation", e);
      }
    }, 500);
    this.pending.unref();
  }
  reconcile() {
    this.index.refresh();
    this.catalog.imports();
    const s = this.s;
    for (const row of this.index.db.all<{ id: string; signature: string }>(
      "SELECT id,signature FROM personal_sources WHERE status='awaiting'",
    )) {
      const c = s.egg.definition.collections[row.id];
      const h =
        Object.values(s.egg.definition.hatchlings).find(
          (h) =>
            c.module &&
            h.module === c.module &&
            scopeAllows(h.scope.read, c.id) &&
            (h.scope.definition === true || (Array.isArray(h.scope.definition) && h.scope.definition.includes("collections"))),
        ) ?? s.egg.definition.hatchlings.h_first;
      if (!h || !scopeAllows(h.scope.read, c.id)) continue;
      const id = "rq_" + signature(["personal-mapping", row.id, row.signature]);
      const request = `Examine collection ${c.id} for the personal workspace. Read its fields and representative positive and negative records through your scoped query. Only edit collections/${c.id}.json, preserving other edits. Set personal:{version:1,mappings:[...]} through the gate. An empty array records an examined source with no personal content. Each mapping needs kind and owner:{field,is}, with optional when:[{field,is}], title/date field IDs, done:{field,is}, party for waiting, original for passes, children and optionally checked for lists. A collection of things the owner follows or wants can supply curios with curation:{kind:"art"|"story"|"product",image,url,price?,publisher?} naming the original and its visual. Use stable field and option IDs. Calendar can bind a source end date or date-range. A category select field can supply its label and color. For a schedule dedicated to the owner (including meals or training), Calendar may use owner:"workspace" with its date. For mixed bookings bind the attendee; deadlines alone are tasks. Include examples:{include:{...},exclude:{...}} naming the relevant fields and their real role values in the positive and negative case. Verify actor, active status and cancellations. Use sameAs for an explicit relation to the original record. Use identity:{provider,account,subject} for a stable external booking reference. Do not classify ambiguous prose. Never invent evidence or modify source records. End when the checked mapping lands.`;
      if (!s.steps.get(id)) {
        s.steps.queue({ hatchling: h.id, request, origin: "review", silent: true, builds: true }, undefined, undefined, id);
        void s.steps.dispatch(id);
      }
    }
  }
  get workspaceId() {
    const db = this.index.db;
    const existing = db.meta("personal:workspace");
    if (existing) return existing;
    const id = randomUUID();
    db.setMeta("personal:workspace", id);
    return id;
  }
  sourceRows(w: Window): PersonalRow[] {
    const indexed = this.index.rows(w).map(({ row }) => row);
    return mailRows(this.index.db, indexed).concat(this.reader.rows(w));
  }
  summary(w: Window): WorkspaceSummary {
    const { index, catalog } = this;
    catalog.imports();
    const db = index.db;
    const messages = inbox(db).filter((r) => !db.get("SELECT 1 FROM personal_state WHERE key=? AND facet='hidden'", r.key));
    const rows = this.sourceRows(w).concat(messages, this.curios.rows());
    this.curios.attachFeedback(rows);
    const codes = rows.filter((r) => r.kind === "passes" && r.code).map((r) => r.code!);
    for (const row of rows) if (row.kind === "live" && codes.some((code) => row.title.includes(code))) row.title = "Activity in progress";
    const folders = catalog.roots();
    return {
      workspace: this.workspaceId,
      interests: this.curios.topics(),
      findingCurios: !!db.get("SELECT 1 FROM curio_topics WHERE due=0 LIMIT 1"),
      savedCurios: db.all<{ key: string }>("SELECT key FROM personal_state WHERE facet='saved-curio'").map((s) => s.key),
      rows,
      checkedTasks: checkedTasks(index, rows.filter((r) => r.kind === "tasks")),
      folders,
      partialHistory: db.meta("personal:mail-gap") === "1",
      declinedViews: db.all<{ key: PersonalPlace }>("SELECT key FROM personal_state WHERE facet='declined-view'").map(r => r.key),
      pins: db.all<{ key: PersonalPlace }>("SELECT key FROM personal_state WHERE facet='pin'").map((r) => r.key),
      hasCreations: workspaceHasCreations(index.egg),
      hasDesktop: !!(folders.length || db.get("SELECT 1 FROM files WHERE coalesce(source,'')<>'appearance' LIMIT 1") || db.get("SELECT 1 FROM desktop_backgrounds LIMIT 1")),
      hasItems: !!(
        folders.length ||
        catalog.hasPublications() ||
        Object.values(index.egg.definition.pages).some((p) => p.kind !== "record") ||
        Object.keys(index.egg.definition.views).length ||
        messages.length ||
        rows.some((r) => r.kind === "curios") ||
        db.get("SELECT 1 FROM files LIMIT 1") ||
        db.get("SELECT 1 FROM records JOIN personal_sources ON collection=personal_sources.id WHERE deleted_at IS NULL LIMIT 1")
      ),
      bindings: Object.fromEntries(db.all<{ block: string; root: string }>("SELECT * FROM personal_imports").map((r) => [r.block, r.root])),
    };
  }
  tell() {
    this.s.egg.stream.emit({ type: "personal" });
  }
  pin(place: PersonalPlace, on: boolean, workspace?: string, decision?: () => void) {
    if (!places.includes(place)) throw new HttpError(400, "Unknown destination");
    if (workspace && workspace !== this.workspaceId) throw new HttpError(409, "Workspace changed");
    const db = this.index.db;
    db.transaction(() => {
      db.run("DELETE FROM personal_state WHERE key=? AND facet IN ('pin','declined-view')", place);
      this.index.remember(place, on ? "pin" : "declined-view", "1");
      decision?.();
    });
    if (!decision) {
      const pending = pendingRail(this.s, place);
      if (pending) void this.s.proposals.withdraw(pending.id);
    }
    this.tell();
  }
  clearChecked() {
    clearChecked(this.index);
    this.tell();
  }
  thread(id: string) {
    const rows = this.index.db.all<Message>("SELECT * FROM personal_messages WHERE thread=? ORDER BY at,seq,id", id);
    if (!rows.length) throw new HttpError(404, "Thread unavailable");
    return rows;
  }
  threadPage(id: string, limit: number) {
    const rows = this.index.db.all<Message>(
      "SELECT * FROM personal_messages WHERE thread=? ORDER BY at DESC,seq DESC,id DESC LIMIT ?",
      id,
      limit + 1,
    );
    if (!rows.length) throw new HttpError(404, "Thread unavailable");
    return { messages: rows.slice(0, limit).reverse(), earlier: rows.length > limit };
  }
  seen(id: string, ids: string[]) {
    const db = this.index.db;
    const count = db.run(
      "UPDATE personal_messages SET seen=1 WHERE thread=? AND seen=0 AND id IN (SELECT value FROM json_each(?))",
      id,
      JSON.stringify(ids),
    ).changes;
    if (count) this.tell();
  }
  async reply(id: string, text: string) {
    const m = this.thread(id)
      .filter((r) => r.direction === "in")
      .at(-1);
    if (!m) throw new HttpError(404, "Conversation unavailable");
    const people = await this.s.phone.people.state();
    this.thread(id);
    const contact = people.contacts.find((c) => c.id === m.contact);
    if (!contact || !text.trim()) throw new HttpError(400, "Choose a contact and enter a reply");
    const result = await this.s.phone.people.ask(this.s.egg.definition.hatchlings.h_first, contact.id, text.trim(), undefined, {
      account: JSON.parse(id)[2],
      message: JSON.parse(m.id)[1],
    });
    if (!result.ok) throw new HttpError(409, result.error);
    await this.s.phone.people.refresh();
    return result;
  }
  act(
    b: {
      key: string;
      revision: string;
      op: string;
      workspace?: string;
      rating?: "like" | "dislike" | "note" | "clear";
      remark?: string;
      feedbackRevision?: string;
      date?: string;
      child?: string;
      childRevision?: string;
      childOccurrence?: string;
      checked?: boolean;
    },
    w: Window,
  ) {
    const { index } = this;
    if (b.workspace && b.workspace !== index.db.meta("personal:workspace")) throw new HttpError(409, "Workspace changed");
    if (b.op === "undone") {
      if (!uncheck(index, b.key)) throw new HttpError(409, "The original changed. Open it again.");
      return this.tell();
    }
    const found = index.rows(w).find((r) => r.row.key === b.key);
    const row = this.summary(w).rows.find((r) => r.key === b.key);
    if (!row || b.revision !== row.revision) throw new HttpError(409, "The original changed. Open it again.");
    const set = (r: PersonalRow, field: string, value: unknown) =>
      applyOps(index.egg.data, {
        actor: "user",
        reason: "Update from personal workspace",
        ops: [{ op: "record.update", id: r.source.id, expectedRevision: r.revision, set: { [field]: value } }],
      });
    if (b.op === "hide") index.remember(row.series ?? row.key, "hidden", "1");
    else if ((b.op === "save" || b.op === "unsave") && row.kind === "curios") {
      this.curios.keep(row, b.op === "save");
    } else if (b.op === "rate" && row.curio && b.rating && typeof b.feedbackRevision === "string")
      this.curios.rate(row, b.rating, b.remark ?? "", b.feedbackRevision);
    else if (b.op === "collapse" && row.kind === "live") index.remember(row.key, "collapsed", "1");
    else if (b.op === "done" && row.kind === "tasks" && row.canComplete && !found) {
      index.remember(row.key, "done", row.revision);
      keepChecked(index, row, { kind: "done" });
    }
    else if (row.occurrence && ["done", "skip", "move"].includes(b.op)) {
      if (b.op === "move" && (!b.date || !Number.isFinite(instant(b.date, w.zone)))) throw new HttpError(400, "Choose a date");
      let moved = b.date;
      if (b.op === "move" && moved?.length === 10 && row.date && row.date.length > 10 && found?.mapping.repeat) {
        const zone = found.mapping.repeat.zone;
        const local = Temporal.Instant.fromEpochMilliseconds(instant(row.date, zone)).toZonedDateTimeISO(zone);
        moved = Temporal.PlainDate.from(moved).toPlainDateTime(local.toPlainTime()).toZonedDateTime(zone).toInstant().toString();
      }
      index.remember(row.key, "occurrence", b.op === "move" ? "move:" + moved : b.op);
      if (b.op === "done" && row.kind === "tasks") keepChecked(index, row, { kind: "occurrence" });
    } else if (b.op === "done" && row.kind === "tasks" && found?.mapping.done) {
      const undo = previousValue(index, row, found.mapping.done.field);
      set(row, found.mapping.done.field, found.mapping.done.is);
      keepChecked(index, row, undo);
    }
    else if (b.op === "check" && row.kind === "lists" && found?.mapping.checked) {
      const child = row.children?.find((c) => c.id === b.child);
      if (!child || child.revision !== b.childRevision || child.occurrence !== b.childOccurrence)
        throw new HttpError(409, "List item changed");
      if (b.checked !== undefined && child.checked === b.checked) return;
      if (child.occurrence) {
        if (child.checked) index.db.run("DELETE FROM personal_state WHERE key=? AND facet='occurrence'", child.occurrence);
        else index.remember(child.occurrence, "occurrence", "done");
      } else set({ ...row, source: { kind: "record", id: child.id }, revision: child.revision }, found.mapping.checked, !child.checked);
    } else throw new HttpError(400, "Open the original to change this item");
    this.tell();
  }
}
