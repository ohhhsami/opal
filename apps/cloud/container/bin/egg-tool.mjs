#!/usr/bin/env node
// One tool under four names. These are a run's only ways to reach outside its machine, and none changes the egg.
//   egg-propose <kind> '<payload json>' --why "..." [--source URL]... [--ask] [--key KEY]
//   egg-propose file <path under /workspace/library> --why "..."
//   egg-approve "<action>" "<what and why>"      prints approved | denied | expired, then what the owner added, if anything
//   egg-remember "<fact>"
//   egg-supervise add <name> "<command>" | rm <name> | list
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const api = process.env.EGG_API;
if (!api) fail("EGG_API is not set. This tool only works inside a hatchling's machine.");

const [name, args] = [basename(process.argv[1]), process.argv.slice(2)];
const flags = { source: [] };
const words = [];
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--source") flags.source.push(args[++i]);
  else if (arg === "--ask") flags.ask = true;
  else if (arg === "--why" || arg === "--key") flags[arg.slice(2)] = args[++i];
  else words.push(arg);
}

async function call(method, path, body) {
  const response = await fetch(`${api}${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  try {
    return { status: response.status, data: JSON.parse(text) };
  } catch {
    return { status: response.status, data: { error: text.slice(0, 300) } };
  }
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

if (name === "egg-propose") {
  const [kind, raw] = words;
  if (!kind || !raw || !flags.why) fail(`usage: egg-propose <kind> '<payload json>' --why "..." [--source URL]`);
  let payload;
  if (kind === "file") payload = { path: raw };
  else {
    try {
      payload = JSON.parse(raw === "-" ? readFileSync(0, "utf8") : raw);
    } catch (error) {
      fail(`payload is not JSON: ${error.message}`);
    }
  }
  const { status, data } = await call("POST", "/propose", {
    kind, payload, why: flags.why, sources: flags.source, ...(flags.ask ? { risk: "ask" } : {}), ...(flags.key ? { key: flags.key } : {}),
  });
  if (status !== 200) fail(`not accepted:\n${(data.errors ?? [data.error]).join("\n")}`);
  console.log(`proposed #${data.seq}${data.fresh ? "" : " (already sent)"}`);
} else if (name === "egg-approve") {
  const [action, detail = ""] = words;
  if (!action) fail(`usage: egg-approve "<action>" "<what and why>"`);
  let { status, data } = await call("POST", "/approval", { action, detail });
  if (status !== 200) fail(data.error ?? "the approval could not be raised");
  while (data.status === "waiting") {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    ({ data } = await call("GET", `/approval/${data.id}`));
  }
  const added = data.remark ? `\nThe owner added: ${data.remark}` : "";
  if (data.status === "once" || data.status === "always") console.log(`approved${added}`);
  else fail(data.status === "deny" ? `denied${added}` : "expired", data.status === "deny" ? 1 : 2);
} else if (name === "egg-remember") {
  const { data } = await call("POST", "/memory", { text: words.join(" ") });
  console.log(data.ok ? "remembered" : "nothing to remember");
} else if (name === "egg-supervise") {
  const [op = "list", program = "", command = ""] = words;
  const { status, data } = await call("POST", "/supervise", { op, name: program, command });
  if (status !== 200) fail(data.error ?? "failed");
  for (const p of data.programs ?? []) console.log(`${p.name}\t${p.command}`);
} else {
  fail(`unknown tool name: ${name}`);
}
