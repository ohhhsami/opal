// The daemon-facing routes of one hatchling, after auth and after provisioning. One handler per CLOUD_ROUTES entry.
import { AppBinding, type CloudRun, CONNECTIONS_MAX, Digest, InboxAck, LOGINS_MAX, MAC_ID, webhookOf } from "@egg/schema";
import { z } from "zod";
import type { Core } from "./core.ts";
import { errorText, fail, json, readJson } from "./http.ts";
import { registeredFiles } from "./store/artifacts.ts";
import { listLibrary, MissingLibraryFile, serveFile } from "./machine/library.ts";
import { signedIn, type ThinksWith } from "./machine/sign-in.ts";
import { startTeaching, stopTeaching, taughtSoFar, teaching } from "./machine/teach.ts";
import { terminal } from "./machine/terminal.ts";
import { getMeta, setMeta } from "./store/sql.ts";
import { safeKey, type Match } from "./routes.ts";
import { enqueue, workFor, type ChatWork, type DueWork } from "./run/work-queue.ts";
import { appUses, bindingsFor } from "./run/app-access.ts";
import { ackSummary, drainWork, flushReplies } from "./run/chat.ts";
import { localOutcome } from "./run/delivery.ts";
import { fire } from "./run/fire.ts";
import { getRun } from "./store/runs.ts";
import type { RunLoop } from "./run/loop.ts";
import { decide, expireApprovals, listApprovals } from "./store/approvals.ts";
import { listActivity } from "./store/activity.ts";
import { hatchlingFrom, storeDigest } from "./store/digest.ts";
import { ack, pull } from "./store/inbox.ts";
import { cloudState } from "./state.ts";

const RunBody = z.strictObject({
  task: z.string().max(12_000).optional(), operation: z.string().regex(/^run_[a-z0-9_]{1,64}$/).optional(), scope: z.string().min(1).max(120).optional(),
  appBindings: z.array(AppBinding).max(CONNECTIONS_MAX + LOGINS_MAX).optional(),
});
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
      return json({ ...stateOf(core), operationReceipts: true, appBindings: true });
    case "run": {
      const body = RunBody.safeParse(request.body ? await readJson(request) : {});
      if (!body.success) return bad(body.error);
      if (teaching(core)) return fail(409, "It is being taught. Run it when the lesson ends");
      // A routine the local half starts says so, so it counts against the day; anything else the owner asked for.
      const from = url.searchParams.get("from");
      const { appBindings } = body.data;
      if (appBindings && (from !== "conversation" || !body.data.operation)) return fail(400, "App bindings require a conversation operation");
      if (from === "conversation" && body.data.operation) {
        const id = body.data.operation;
        const inserted = enqueue(sql, id, "conversation", { routine: "", due: "", zone: "", task: body.data.task ?? "", scope: body.data.scope, appBindings });
        if (!inserted) {
          const row = sql.exec<{ payload: string }>("SELECT payload FROM work_queue WHERE id=? AND trigger='conversation'", id)[0];
          if (!row || JSON.stringify((JSON.parse(row.payload) as DueWork).appBindings) !== JSON.stringify(appBindings))
            return fail(409, "This operation was already requested with different app access");
        }
        await drainWork(core, hooks.loop);
        return json({ run: id });
      }
      const begun = await hooks.loop.begin(from === "routine" ? "schedule" : from === "conversation" ? "conversation" : "manual", body.data.task ?? null, undefined, undefined, from === "conversation" ? body.data.scope : undefined);
      return begun.run === null ? json({ run: null, error: begun.reason }, begun.reason === "busy" ? 409 : 429) : json(begun);
    }
    case "runOf": {
      const run = getRun(sql, route.params.run ?? "");
      if (!run) {
        const row = sql.exec<{state: string}>("SELECT state FROM work_queue WHERE id=? AND trigger='conversation'", route.params.run)[0];
        if (row) return json({ id: route.params.run, status: row.state === "queued" ? "starting" : "done", outcome: row.state === "queued" ? null : row.state, answer: null, endedAt: null, appUses: [] });
        return fail(404, "no such run");
      }
      return json({ id: run.id, status: run.status, outcome: localOutcome(sql, run), answer: run.answer ?? null, endedAt: run.ended_at,
        appUses: appUses(sql, run.id), siteProblem: getMeta<CloudRun["siteProblem"]>(sql, "apps.problem." + run.id) ?? undefined } satisfies CloudRun);
    }
    case "stop":
      return json({ stopped: await hooks.loop.stop("the owner stopped it") });
    case "inbox": {
      const named = url.searchParams.get("mac");
      const mac = named && MAC_ID.test(named) ? named : null;
      const page = pull(sql, core.id, after(url), undefined, mac ? { mac, claims: await core.hub().macMayTake(mac) } : undefined);
      for (const item of page.items) {
        if ("elsewhere" in item) continue;
        if (url.searchParams.get("apps") === "1") {
          item.appBindings = bindingsFor(sql, item.run);
          item.appUses = appUses(sql, item.run);
        }
        const work = workFor(sql,item.run);
        if (work?.trigger === "chat") item.request = { id:work.id, text:(JSON.parse(work.payload) as ChatWork).texts.join("\n") };
      }
      return json(page);
    }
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
      const groups = new Map<string, typeof changes>();
      for (const item of changes) {
        const run = sql.exec<{run: string}>("SELECT run FROM inbox WHERE seq=?", item.seq)[0]?.run;
        if (run) groups.set(run, [...(groups.get(run) ?? []), item]);
      }
      for (const [run, items] of groups) {
        const said = ackSummary(sql, items);
        const work = workFor(sql, run);
        const route = work ? JSON.parse(work.payload) as ChatWork : null;
        if (items.some(i => i.note?.startsWith("Verified file_"))) sql.exec("UPDATE work_queue SET verification='verified' WHERE run=?",run);
        if (said && route?.request) {
          const operation = "ack:" + items.map(i => i.seq + i.outcome).join(",");
          sql.exec("INSERT OR IGNORE INTO reply_outbox VALUES(?,?,?,?,'pending')",operation,route.channel,route.request,said);
        } else if (said) core.background(async () => void await core.say(said,false,route?.channel));
      }
      core.background(() => flushReplies(core));
      return json(recorded);
    }
    case "activity":
      return json({ entries: listActivity(sql, after(url)) });
    case "library": {
      const registered = await registeredFiles(sql, core.id);
      const paths = new Set(registered.map(f => f.original));
      const loose = (await listLibrary(machine, sql)).filter(f => !paths.has(f.key));
      return json({ files: [...registered.filter(f => !f.ambiguous), ...loose] });
    }
    case "file": {
      const key = safeKey(route.params.key ?? "");
      if (!key) return fail(400, "bad file key");
      try {
        const catalog = await registeredFiles(sql, core.id);
        const saved = catalog.find(f => f.id === key || f.key === key || f.original === key);
        if (saved?.ambiguous || !saved && /^file_[0-9a-f]{64}$/.test(key)) return fail(404, "Original bytes unavailable");
        const response = await serveFile(machine, core.env.WORKSPACES, core.object, saved?.key ?? key, saved?.name);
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
