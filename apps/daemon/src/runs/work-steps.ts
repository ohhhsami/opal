// One durable delivery per recipient or delegated step. Accepting it and creating its run commit together.
import { WAITING_APP } from "./setup-work.ts";
import { newId, expectedResult } from "@egg/schema";
import type { Services } from "../services.ts";
import type { StartInput } from "./runner.ts";

type Step = { id: string; parent: string | null; input: string; dependency: string | null; state: string; run: string | null; result: string | null };

export class WorkSteps {
  private s: Services;
  constructor(s: Services) { this.s = s; }
  private get db() { return this.s.egg.db; }
  get(id: string) { return this.db.get<Step>("SELECT * FROM work_steps WHERE id=?", id); }

  queue(input: StartInput, parent?: string, dependency?: string, id = newId("rq")): string {
    if (dependency && (!parent || this.get(dependency)?.parent !== parent)) throw new Error("The prerequisite must be a step of this request.");
    this.db.run("INSERT OR IGNORE INTO work_steps(id,parent,input,dependency,state) VALUES(?,?,?,?,'queued')", id, parent ?? null, JSON.stringify(input), dependency ?? null);
    if (input.origin === "schedule") {
      this.db.run("INSERT OR IGNORE INTO work_baselines(step,journal_seq) SELECT ?,COALESCE(MAX(seq),0) FROM journal WHERE at<=?", id, input.due ?? new Date().toISOString());
    }
    if (parent) this.refresh(parent);
    return id;
  }

  async dispatch(id: string): Promise<string | null> {
    const step = this.get(id);
    if (!step || step.state !== "queued") return step?.result ?? null;
    if (step.dependency && this.get(step.dependency)?.state !== "verified") return null;
    const input = JSON.parse(step.input) as StartInput;
    if (input.make && input.talk && this.s.runs.runIn(input.talk)) return null;
    if (step.parent && this.s.runs.requests.get(step.parent)?.status === "dropped") return null;
    try {
      const out = await this.s.runs.start({ ...input, step: id });
      if (!out) return null;
      const result = out.text.trim() || out.run.note || out.run.status;
      const state = "checking";
      this.db.run("UPDATE work_steps SET result=?,state=? WHERE id=? AND run=?", result, state, id, out.run.id);
      this.reconcile();
      return result;
    } catch (e) {
      this.db.run("UPDATE work_steps SET state='blocked',result=? WHERE id=?", String(e), id);
      if (step.parent) this.refresh(step.parent);
      return String(e);
    }
  }

  reconcile(): void {
    for (const step of this.db.all<Step>("SELECT * FROM work_steps WHERE state IN ('running','checking')")) {
      if (!step.run) continue;
      const run = this.s.runs.get(step.run);
      if (!run || ["queued","running","checking","paused","waiting"].includes(run.status)) continue;
      const child = this.db.get<{status: string}>("SELECT status FROM requests WHERE id=?", step.id);
      if (child?.status === "working") continue;
      if (child?.status === "waiting" && (this.db.get("SELECT 1 FROM work_steps WHERE parent=?", step.id) ||
        [WAITING_APP, "Waiting for your computer"].includes(this.s.runs.requests.get(step.id)?.note ?? ""))) continue;
      const state = run.status === "done" && (!child || child.status === "done") ? "verified" : "blocked";
      this.db.transaction(() => {
        this.db.run("UPDATE work_steps SET state=?, result=COALESCE(result,?) WHERE id=?", state, run.note ?? run.status, step.id);
        if (step.parent) this.refresh(step.parent);
      });
      if (state === "verified") for (const row of this.db.all<{id: string}>("SELECT id FROM work_steps WHERE dependency=? AND state='queued'", step.id)) void this.dispatch(row.id);
    }
  }

  retry(request: string, run: string): void {
    this.db.run("UPDATE work_steps SET state='running',run=?,result=NULL WHERE id=?", run, request);
  }

  refresh(parent: string): void {
    const steps = this.db.all<Step>("SELECT * FROM work_steps WHERE parent=? ORDER BY rowid", parent);
    if (!steps.length) return;
    const pending = steps.find(step => step.state !== "verified");
    let note = pending ? "Waiting for helper" : null;
    let status = pending ? "waiting" : "done";
    let resultId: string | null = null;
    let said: string | null = null;
    if (!pending) {
      const request = this.s.runs.requests.get(parent);
      const expected = expectedResult(request?.text ?? "");
      const results = this.db.all<{said:string|null;result_id:string|null;run:string}>(`SELECT q.said,q.result_id,q.run FROM work_steps s JOIN requests q ON q.id=s.id WHERE s.parent=? AND q.status='done' ORDER BY s.rowid DESC`,parent);
      const savedChange = (run: string) => {
        const save = this.s.runs.details(run)?.lastSave;
        return !!save && !save.undone;
      };
      const result = results.find(r => expected === "publication" ? !!this.db.meta("published:" + r.run)
        : expected === "file" || expected === "markdown" ? !!r.result_id?.startsWith("file_")
        : expected === "change" ? savedChange(r.run) : true);
      if (result) { said = result.said; resultId = result.result_id; }
      else { status = "open"; note = "Completion unconfirmed"; }
    }
    this.db.run("UPDATE requests SET status=?,note=?,said=COALESCE(?,said),result_id=?,updated=? WHERE id=? AND status!='dropped'",status,note,said,resultId,new Date().toISOString(),parent);
    this.s.runs.requests.tell();
  }

  drain(): void {
    this.reconcile();
    // Repair older parents left waiting between the final child commit and the parent update.
    for (const row of this.db.all<{id: string}>(`SELECT q.id FROM requests q WHERE q.status='waiting'
      AND EXISTS (SELECT 1 FROM work_steps s WHERE s.parent=q.id)
      AND NOT EXISTS (SELECT 1 FROM work_steps s WHERE s.parent=q.id AND s.state!='verified')`)) this.refresh(row.id);
    for (const step of this.db.all<{id: string}>("SELECT id FROM work_steps WHERE state='queued' ORDER BY rowid")) void this.dispatch(step.id);
  }
}
