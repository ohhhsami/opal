// Setting the cloud up from inside the app, and deploying it again when this copy carries a newer worker: the same
// steps as `pnpm cloud:deploy`, run by the daemon, so nobody needs a terminal. Cloudflare's sign-in opens in the
// browser. Nothing here asks for or holds a model key.
import { spawn } from "node:child_process";
import { join } from "node:path";

export type CloudSetupState = { status: "idle" | "running" | "done" | "failed"; step: string; detail: string };

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").trim();

export class CloudSetup {
  state: CloudSetupState = { status: "idle", step: "", detail: "" };
  private command: string[];
  constructor(command: string[] = ["bash", join(ROOT, "apps", "cloud", "deploy.sh")]) { this.command = command; }

  /**
   * Starts the setup unless one is already running. `done` is called when it has finished, either way. `extra`
   * goes to the script: "update" deploys again and never makes a new address, token or vault key.
   */
  start(done: (ok: boolean) => void = () => undefined, extra: string[] = []): CloudSetupState {
    if (this.state.status === "running") return this.state;
    this.state = { status: "running", step: "Starting", detail: "" };
    const [bin, ...args] = [...this.command, ...extra];
    const child = spawn(bin!, args, { cwd: ROOT, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let last = "";
    const read = (chunk: Buffer) => {
      for (const raw of chunk.toString().split("\n")) {
        const line = plain(raw);
        if (!line) continue;
        // The script names each step on a line of its own. Anything else is detail, kept for when it fails.
        if (line.startsWith("== ")) this.state = { ...this.state, step: line.slice(3) };
        else if (line.startsWith("Stopped: ")) last = line.slice(9);
        else if (!/^[\u2500-\u257f\s]+$/.test(line)) last = line;
        this.state = { ...this.state, detail: last.slice(0, 200) };
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", (e) => { this.state = { status: "failed", step: this.state.step, detail: e.message }; done(false); });
    child.on("exit", (code) => {
      this.state = code === 0 ? { status: "done", step: "Connected", detail: "" } : { status: "failed", step: this.state.step, detail: last.slice(0, 200) || `The setup stopped (${code})` };
      done(code === 0);
    });
    return this.state;
  }
}
