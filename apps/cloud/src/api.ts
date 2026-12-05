// The daemon-facing routes of one hatchling, after auth and after provisioning. One handler per CLOUD_ROUTES entry.
import { type CloudRun, Digest, InboxAck, webhookOf } from "@egg/schema";
import { z } from "zod";
import type { Core } from "./core.ts";
import { errorText, fail, json, readJson } from "./http.ts";
import { listLibrary, MissingLibraryFile, serveFile } from "./machine/library.ts";
import { signedIn, type ThinksWith } from "./machine/sign-in.ts";
import { startTeaching, stopTeaching, taughtSoFar, teaching } from "./machine/teach.ts";
import { terminal } from "./machine/terminal.ts";
import { getMeta, setMeta } from "./store/sql.ts";
import { safeKey, type Match } from "./routes.ts";
import { ackSummary } from "./run/chat.ts";
import { localOutcome } from "./run/delivery.ts";
import { fire } from "./run/fire.ts";
import { getRun } from "./store/runs.ts";
import type { RunLoop } from "./run/loop.ts";
import { decide, expireApprovals, listApprovals } from "./store/approvals.ts";
import { listActivity } from "./store/activity.ts";
import { hatchlingFrom, storeDigest } from "./store/digest.ts";
import { ack, pull } from "./store/inbox.ts";
import { cloudState } from "./state.ts";

const RunBody = z.strictObject({ task: z.string().max(12_000).optional() });
const TeachBody = z.strictObject({ op: z.enum(["start", "stop"]) });
const TerminalBody = z.strictObject({ command: z.string().min(1).max(20_000) });
/** `remark`: what the owner wrote with their answer, as in a chat. The run reads it with the answer. */
const ApproveBody = z.strictObject({ decision: z.enum(["once", "always", "deny"]), remark: z.string().max(2000).optional() });

export type Hooks = {
  loop: RunLoop;
  /** A newer hatchling file arrived: store it and re-plan the schedule. */
  adopt(hatchling: NonNullable<ReturnType<typeof hatchlingFrom>>): Promise<void>;
  /** Keeps the idle check going while the machine is up. */
  housekeeping(): Promise<void>;
  /** Wipes the object once the response is out. */
  destroyLater(): Promise<void>;
};

const bad = (error: z.ZodError): Response => fail(400, "invalid body", error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "body"}: ${i.message}`));
const after = (url: URL): number => Number(url.searchParams.get("after") ?? 0) || 0;

export function stateOf(core: Core) {
  const m = core.machine.state;
  return cloudState(core.sql, core.identity().hatchling, {
    running: core.machine.running, exists: m.baseImage !== null, snapshotAt: m.snapshot?.at ?? null, workspaceBackupAt: m.backups[0]?.at ?? null,
    signedIn: signedIn(core), thinksWith: getMeta<ThinksWith>(core.sql, "thinksWith") ?? undefined,
  }, new Date(), core.identity().budget === true);
}

export async function handle(route: Match, request: Request, url: URL, core: Core, hooks: Hooks): Promise<Response> {
  const { sql, machine } = core;
  switch (route.name) {
    case "digest": {
      const body = Digest.safeParse(await readJson(request));
      if (!body.success) return bad(body.error);
      const newer = hatchlingFrom(body.data, core.id);
      if (newer) await hooks.adopt(newer);
      const info = storeDigest(sql, body.data, core.identity().hatchling.scope.read);
      return json({ ok: true, commit: info.commit, collections: info.collections, dropped: info.dropped });
    }
    case "state":
      return json(stateOf(core));
    case "run": {
      const body = RunBody.safeParse((await readJson(request)) ?? {});
      if (!body.success) return bad(body.error);
      if (teaching(core)) return fail(409, "It is being taught. Run it when the lesson ends");
      // A routine the local half starts says so, so it counts against the day; anything else the owner asked for.
      const from = url.searchParams.get("from");
      const begun = await hooks.loop.begin(from === "routine" ? "schedule" : from === "conversation" ? "conversation" : "manual", body.data.task ?? null);
      return begun.run === null ? json({ run: null, error: begun.reason }, begun.reason === "busy" ? 409 : 429) : json(begun);
    }
    case "runOf": {
      const run = getRun(sql, route.params.run ?? "");
      if (!run) return fail(404, "no such run");
      return json({ id: run.id, status: run.status, outcome: localOutcome(sql, run), answer: run.answer ?? null, endedAt: run.ended_at } satisfies CloudRun);
    }
    case "stop":
      return json({ stopped: await hooks.loop.stop("the owner stopped it") });
    case "inbox":
      return json(pull(sql, core.id, after(url)));
    case "ack": {
      const body = InboxAck.safeParse(await readJson(request));
      if (!body.success) return bad(body.error);
      const changes: InboxAck["results"] = [];
      const recorded = ack(sql, body.data, new Date(), (receipt, run) => {
        changes.push(receipt);
        const reason = receipt.note ? ` — ${receipt.note}` : "";
        core.log("note", `Opal reported ${receipt.outcome} for item ${receipt.seq}${reason}`, run);
      });
      // Changes a chat run proposed have now reached the egg, or not. The owner is told where they asked.
      const said = ackSummary(sql, changes);
      if (said) core.background(async () => void (await core.say(said)));
      return json(recorded);
    }
    case "activity":
      return json({ entries: listActivity(sql, after(url)) });
    case "library":
      return json({ files: await listLibrary(machine, sql) });
    case "file": {
      const key = safeKey(route.params.key ?? "");
      if (!key) return fail(400, "bad file key");
      try {
        const response = await serveFile(machine, core.env.WORKSPACES, core.id, key);
        if (machine.running) await hooks.housekeeping();
        return response;
      } catch (cause) {
        return cause instanceof MissingLibraryFile ? fail(404, "file not found", cause.message) : fail(503, "file unavailable", errorText(cause));
      }
    }
    case "approvals":
      expireApprovals(sql, new Date());
      return json({ approvals: listApprovals(sql) });
    case "approve": {
      const body = ApproveBody.safeParse(await readJson(request));
      if (!body.success) return bad(body.error);
      const result = decide(sql, route.params.approval ?? "", body.data.decision, new Date(), body.data.remark);
      if (!result.ok) return fail(result.reason === "unknown" ? 404 : 409, result.reason);
      core.log("approval", `${body.data.decision}: ${result.approval.action}${result.approval.remark ? `. The owner added: ${result.approval.remark}` : ""}`, result.approval.run);
      return json({ approval: result.approval });
    }
    case "terminal": {
      const body = TerminalBody.safeParse(await readJson(request));
      if (!body.success) return bad(body.error);
      core.log("command", body.data.command);
      await hooks.housekeeping();
      return terminal(machine, body.data.command);
    }
    case "hook": {
      const found = webhookOf(core.identity().hatchling, route.params.watch ?? "");
      if (!found || found.routine.paused) return fail(404, "unknown route");
      const watch = found.trigger;
      const body = await request.text();
      // At most one run a minute from one webhook, and none while it is being taught: run/fire.ts.
      return json(await fire(core, hooks.loop, found, `Webhook ${watch.name}`, `The webhook "${watch.name}" fired.`, body), 202);
    }
    case "teach": {
      const body = TeachBody.safeParse(await readJson(request));
      if (!body.success) return bad(body.error);
      if (body.data.op === "stop") return json(await stopTeaching(core));
      const started = startTeaching(core);
      if (!started.ok) return fail(started.status, started.error);
      await hooks.housekeeping();
      return json({ ok: true });
    }
    case "taught":
      return json(await taughtSoFar(core));
    case "screen":
    case "shell":
      return fail(426, "this is a WebSocket");
    case "reset":
      await hooks.loop.stop("the machine was reset");
      await machine.reset();
      core.log("note", "Machine reset to the base image. The workspace returns on the next wake.");
      return json({ ok: true });
    case "remove":
      await hooks.loop.stop("the helper was removed");
      await machine.remove();
      await hooks.destroyLater();
      return json({ ok: true });
    default:
      return fail(404, "unknown route");
  }
}
