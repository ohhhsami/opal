// Runs the daemon and the app together for development: `pnpm dev`, then open http://localhost:5173 in Chrome.
import { spawn } from "node:child_process";

const run = (name: string, command: string, args: string[]) => {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], env: process.env });
  const tag = (chunk: Buffer) => process.stdout.write(chunk.toString().split("\n").filter(Boolean).map((l) => `[${name}] ${l}\n`).join(""));
  child.stdout.on("data", tag);
  child.stderr.on("data", tag);
  child.on("exit", (code) => { if (code) process.exit(code); });
  return child;
};

const children = [run("daemon", "node", ["--watch-path=apps/daemon/src", "--watch-path=packages/schema/src", "apps/daemon/src/main.ts"]), run("app", "pnpm", ["--filter", "@egg/web", "dev"])];
const stop = () => { for (const c of children) c.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
