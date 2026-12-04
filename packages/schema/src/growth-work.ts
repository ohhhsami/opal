// The same work is shown before approval and passed to the assistant on approval.
import type { GrowthPath, GrowthRecord } from "./growth.ts";

const finished = "Finishes counts runs that complete successfully. The review also checks how many recent runs failed.";
const checks: Record<string, string> = {
  gp_first_build: finished,
  gp_first_task: finished,
  gp_run_now: finished,
  gp_look_over: finished,
  gp_fix_failures: "Reliable improves when fewer of the helper's completed attempts end in failure.",
  gp_schedule: "On its own counts an active routine with a time or trigger. A paused routine does not count.",
  gp_teach: "Taught counts saved preference notes. The review checks that the helper has notes to use on its next run.",
  gp_proposals: "Used tracks the share of proposals you accept. The next proposals you review show whether the feedback helped.",
  gp_helper: "Opal’s On its own score counts helpers with active routines that can start without a prompt.",
  gp_tidier: "Automation counts helpers assigned to this module and whether they can run on a schedule.",
  gp_input: "Input measures how many collections have a form or quick-add control on a page.",
};

export function growthWork(path: GrowthPath, kind: GrowthRecord["subjectKind"]) {
  let task = path.task;
  let benefit = path.unlocks;
  let check = path.check ?? checks[path.id];
  if (path.id === "gp_input") {
    task ??= "Find the collection missing an entry control. Add a quick-add field to its page and verify that submitting it creates a record.";
  } else if (path.id === "gp_tidier") {
    task ??= "Set up a helper for this module to find duplicate records and inconsistent values and propose corrections for review.";
  } else if (path.id.startsWith("gp_block_")) {
    task ??= `Find the temporary control on the page. Replace it with the requested control and test it with the same records: ${path.unlocks}.`;
    benefit = "You can use the control originally requested for this page.";
    check = "Fit is reviewed against the original request and the gaps recorded for this module.";
  } else if (!path.id.startsWith("gp_x_") && !check) {
    task ??= `Complete the work left for later and check the result: ${path.unlocks || path.title}.`;
    benefit = `Finishes the part left out of the earlier work: ${path.unlocks || path.title}.`;
    check = kind === "hatchling" ? finished : "Fit is reviewed against the original request and the work left for later.";
  }
  return { task: task ?? path.title, benefit, check };
}
