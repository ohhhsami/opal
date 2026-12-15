#!/usr/bin/env node
// One tool under seven names. These are a run's only ways to reach outside its machine, and none changes the egg.
//   egg-propose <kind> '<payload json>' --why "..." [--source URL]... [--ask] [--key KEY]
//   egg-propose file <path under /workspace/library> --why "..."
//   egg-approve "<action>" "<what and why>"      prints approved | denied | expired, then what the owner added, if anything
//   egg-remember "<fact>"
//   egg-supervise add <name> "<command>" | rm <name> | list
//   egg-app list | find <app> "<what>" | run <ACTION> '<args json>'   the owner's apps: plan/43-app-actions.md
//   egg-pay <amount> <currency> "<shop>" "<what>" [--card <last four>] [--into <part>]   one of the owner's cards, typed into
//     the open checkout. --into types one part into the box that is clicked into, when the form was not found
//   egg-login <site> [--renew]   the site opened signed in as the owner, with the session saved on the Mac: plan/47-logins.md
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const api = process.env.EGG_API;
if (!api) fail("EGG_API is not set. This tool only works inside a helper's machine.");

const [name, args] = [basename(process.argv[1]), process.argv.slice(2)];
const flags = { source: [] };
const words = [];
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--source") flags.source.push(args[++i]);
  else if (arg === "--ask") flags.ask = true;
  else if (arg === "--renew") flags.renew = true;
  else if (arg === "--why" || arg === "--key" || arg === "--card" || arg === "--into") flags[arg.slice(2)] = args[++i];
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

/** Waits for the owner's answer to a card. Ends the program on anything but a yes. */
async function answered(card) {
  console.error(`Waiting for the owner: ${card.action}`);
  let data = card;
  while (data.status === "waiting") {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    ({ data } = await call("GET", `/approval/${card.id}`));
  }
  if (data.status === "deny") fail(`denied${data.remark ? `\nThe owner added: ${data.remark}` : ""}`, 1);
  if (data.status === "expired") fail("expired", 2);
  if (data.remark) console.error(`The owner added: ${data.remark}`);
}

/** One call that may need the owner's yes first: asks, waits, then calls again with the yes. */
async function withYes(path, body) {
  let { data } = await call("POST", path, body);
  if (data.ask) {
    await answered(data.ask);
    ({ data } = await call("POST", path, { ...body, approval: data.ask.id }));
  }
  if (!data.ok) fail(data.error ?? data.errors?.join("\n") ?? "failed");
  return data;
}

const argText = (a) => `  ${a.key}${a.required ? "" : "?"}: ${a.type}${a.about ? `  ${a.about}` : ""}`;

if (name === "egg-app") {
  const [op = "list", first = "", second = ""] = words;
  if (op === "list") {
    const { data } = await call("POST", "/app", { op });
    if (!data.ok) fail(data.error ?? "failed");
    console.log(data.facts);
    for (const a of data.apps ?? []) console.log(`egg-app find ${a.app}\t${a.name}\t${a.at}`);
    for (const l of data.sites ?? []) console.log(`egg-login ${l.site}\t${l.at}`);
  } else if (op === "find") {
    if (!first) fail(`usage: egg-app find <app> "<what>"`);
    const { data } = await call("POST", "/app", { op, app: first, query: second });
    if (!data.ok) fail(data.error ?? "failed");
    if (!data.actions.length) console.log("Nothing found. Try other words.");
    for (const a of data.actions) console.log(`${a.action}  ${a.name}  (${a.reads ? "reads" : "changes: asks the owner"})\n  ${a.does}\n${a.args.map(argText).join("\n")}\n`);
  } else if (op === "run") {
    if (!first) fail(`usage: egg-app run <ACTION> '<args json>'`);
    let args = {};
    try { args = JSON.parse(second === "-" ? readFileSync(0, "utf8") : second || "{}"); } catch (error) { fail(`args are not JSON: ${error.message}`); }
    const data = await withYes("/app", { op, action: first, args });
    console.log(data.data);
  } else {
    fail("usage: egg-app list | find <app> \"<what>\" | run <ACTION> '<args json>'");
  }
} else if (name === "egg-pay") {
  const [amount, currency, shop, what = ""] = words;
  if (!amount || !currency || !shop || !(Number(amount) > 0)) fail(`usage: egg-pay <amount> <currency> "<shop>" "<what>" [--card <last four>] [--into number|expiry|month|year|code|name]`);
  const data = await withYes("/pay", { amount: Number(amount), currency, shop, what, card: flags.card ?? "", ...(flags.into ? { into: flags.into } : {}) });
  console.log(data.whole ? `${data.filled}\nThe card is typed in. Check the total on the page is ${Number(amount).toFixed(2)} ${currency.toUpperCase()}, then place the order. If it differs, stop and say so.` : data.filled);
} else if (name === "egg-login") {
  const [site] = words;
  if (!site) fail("usage: egg-login <site> [--renew]");
  const { data } = await call("POST", "/login", { site, ...(flags.renew ? { renew: true } : {}) });
  if (!data.ok) fail(data.error ?? "The saved sign-in could not be opened.");
  console.log(data.opened);
} else if (name === "egg-propose") {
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
