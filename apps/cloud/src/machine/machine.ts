// One hatchling's virtual computer: wake, restore, run commands, save, sleep. Stopping a machine clears its disk.
import { DirectoryBackup, Files, type DirectoryBackupRecord } from "@cloudflare/sandbox";
import { errorText } from "../http.ts";
import { INTERNAL_HOST } from "../net/policy.ts";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";
import { BACKUP_EXCLUDE, EGG_DIR, ENTRYPOINT, LIBRARY, USER, WORKSPACE, machineEnv } from "./env.ts";

/** The platform's own idle stop, as a safety net. The object normally saves and stops the machine itself, sooner. */
const SAFETY_MS = 30 * 60_000;
export const IDLE_MS = 10 * 60_000;
export const SNAPSHOT_EVERY_MS = 15 * 60_000;

export type Origin = "running" | "snapshot" | "image+backup" | "image";
export type MachineState = {
  /** The image the disk was built from. A snapshot only restores onto the same image. */
  baseImage: string | null;
  snapshot: { id: string; size: number; at: string; image: string } | null;
  /** Workspace backups in R2, newest first. Two are kept. */
  backups: (DirectoryBackupRecord & { at: string })[];
  origin: Origin | null;
  activeAt: string | null;
};
export type Output = { code: number; out: string; err: string };
type Note = (kind: "note" | "error", text: string) => void;

const READY = `for i in $(seq 150); do [ "$(cat /run/egg-ready 2>/dev/null)" = "$(cat /proc/sys/kernel/random/boot_id)" ] && exit 0; sleep 0.2; done; exit 1`;
const EMPTY: MachineState = { baseImage: null, snapshot: null, backups: [], origin: null, activeAt: null };
const text = (bytes: ArrayBuffer): string => new TextDecoder().decode(bytes);

export class Machine {
  readonly #ctx: DurableObjectState;
  readonly #env: Env;
  readonly #sql: Sql;
  readonly #id: string;
  readonly #model: () => string;
  readonly #note: Note;
  /** Runs once after each real start, before `wake` returns. */
  woke: (origin: Origin) => Promise<void> = async () => undefined;
  #waking: Promise<Origin> | null = null;
  #files: Files | null = null;
  #backups: DirectoryBackup | null = null;
  #disk: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env, sql: Sql, id: string, model: () => string, note: Note) {
    this.#ctx = ctx;
    this.#env = env;
    this.#sql = sql;
    this.#id = id;
    this.#model = model;
    this.#note = note;
  }

  get container(): Container {
    const container = this.#ctx.container;
    if (!container) throw new Error("No container is attached to this object");
    return container;
  }

  get running(): boolean {
    return this.#ctx.container?.running ?? false;
  }

  get state(): MachineState {
    return { ...EMPTY, ...getMeta<MachineState>(this.#sql, "machine") };
  }

  get files(): Files {
    return (this.#files ??= new Files(this.container));
  }

  touch(): void {
    this.#save({ activeAt: new Date().toISOString() });
  }

  idleFor(now: Date): number {
    return now.getTime() - Date.parse(this.state.activeAt ?? now.toISOString());
  }

  snapshotDue(now: Date): boolean {
    const at = this.state.snapshot?.at;
    return this.running && (!at || now.getTime() - Date.parse(at) >= SNAPSHOT_EVERY_MS);
  }

  /** Starts the machine if it is stopped. Callers share one start. */
  wake(): Promise<Origin> {
    this.#waking ??= this.#wake().finally(() => (this.#waking = null));
    return this.#waking;
  }

  async #wake(): Promise<Origin> {
    const container = this.container;
    if (container.running) {
      await container.setInactivityTimeout(SAFETY_MS);
      this.touch();
      return "running";
    }
    const image = container.images.base;
    if (!image) throw new Error("The base image is missing from the container configuration");
    const state = this.state;
    const snapshot = state.snapshot?.image === image ? state.snapshot : null;
    let origin: Origin = "image";
    if (snapshot) {
      try {
        await this.#boot({ containerSnapshot: { id: snapshot.id } });
        origin = "snapshot";
      } catch (cause) {
        this.#note("error", `Snapshot could not be restored: ${errorText(cause)}`);
        await container.destroy().catch(() => undefined);
        this.#save({ snapshot: null });
      }
    }
    if (origin !== "snapshot") {
      await this.#boot({ image });
      const backup = state.backups[0];
      if (backup) {
        await this.#store().restore(backup);
        origin = "image+backup";
      }
      await this.run(["mkdir", "-p", LIBRARY, EGG_DIR]);
      this.#save({ baseImage: image });
      if (state.baseImage) this.#note("note", "Rebuilt from the base image and the workspace backup. Installed tools need reinstalling.");
    }
    this.#save({ origin });
    this.touch();
    await this.woke(origin);
    return origin;
  }

  async #boot(from: { image: string } | { containerSnapshot: { id: string } }): Promise<void> {
    const container = this.container;
    const outbound = this.#ctx.exports.Outbound({ props: { hatchling: this.#id } });
    // Registered before the start so the interception certificate exists when the entrypoint trusts it.
    await container.interceptOutboundHttps("*", outbound);
    const common = { entrypoint: ENTRYPOINT, enableInternet: false, instance: this.#env.EGG_INSTANCE, env: this.env(), labels: { hatchling: this.#id } };
    container.start("image" in from ? { ...common, image: from.image } : { ...common, containerSnapshot: from.containerSnapshot });
    // Named hosts first. The catch-all takes every host registered after it.
    await container.interceptOutboundHttp(INTERNAL_HOST, outbound);
    await this.#store().intercept();
    await container.interceptAllOutboundHttp(outbound);
    // exec waits for a machine that is still starting. The entrypoint marks the moment its certificates are trusted.
    const ready = await container.exec(["bash", "-c", READY], { stdout: "ignore", stderr: "ignore" });
    if ((await ready.exitCode) !== 0) throw new Error("The machine did not start");
    await container.setInactivityTimeout(SAFETY_MS);
  }

  env(): Record<string, string> {
    return machineEnv(this.#id, this.#model());
  }

  /** Runs a command to the end. For long work use `detach` and poll. */
  async run(command: string[], options: { root?: boolean; cwd?: string } = {}): Promise<Output> {
    const process = await this.container.exec(command, { cwd: options.cwd ?? WORKSPACE, env: this.env(), ...(options.root ? {} : { user: USER }) });
    const output = await process.output();
    return { code: output.exitCode, out: text(output.stdout), err: text(output.stderr) };
  }

  sh(script: string): Promise<Output> {
    return this.run(["bash", "-c", script]);
  }

  /** Starts a script that puts its own work in the background. Nothing is piped back, so the work outlives this call. */
  async detach(command: string[]): Promise<number> {
    const process = await this.container.exec(command, { cwd: WORKSPACE, env: this.env(), user: USER, stdout: "ignore", stderr: "ignore" });
    return process.exitCode;
  }

  /** Backs up /workspace to R2. This is the long-term copy and the floor when a snapshot is missing. */
  backup(): Promise<void> {
    return this.#exclusive(async () => {
      const record = await this.#store().backup({ dir: WORKSPACE, name: this.#id, exclude: BACKUP_EXCLUDE });
      const all = [{ ...record, at: new Date().toISOString() }, ...this.state.backups];
      this.#save({ backups: all.slice(0, 2) });
      for (const old of all.slice(2)) await this.#store().delete(old).catch(() => undefined);
    });
  }

  /** Snapshots the whole disk: installed software and browser sign-ins. Beta, so a failure is noted, not fatal. */
  snapshot(): Promise<boolean> {
    return this.#exclusive(async () => {
      try {
        const taken = await this.container.snapshotContainer({ name: this.#id });
        const image = this.state.baseImage ?? this.container.images.base ?? "";
        this.#save({ snapshot: { id: taken.id, size: taken.size, at: new Date().toISOString(), image } });
        return true;
      } catch (cause) {
        this.#note("error", `Snapshot failed. The workspace backup still holds the work: ${errorText(cause)}`);
        return false;
      }
    });
  }

  /** Backup and snapshot. True when at least one of them holds the current state. */
  async save(): Promise<boolean> {
    const backedUp = await this.backup().then(() => true, (cause) => (this.#note("error", `Workspace backup failed: ${errorText(cause)}`), false));
    const snapped = await this.snapshot();
    return backedUp || snapped;
  }

  /** Saves, then stops the machine. A machine whose state could not be saved at all is left running. */
  async sleep(): Promise<boolean> {
    if (!this.running) return true;
    // Chromium writes cookies late. Closing it first is what makes a sign-in last.
    await this.sh("pkill -TERM chromium; for i in 1 2 3 4 5 6 7 8; do pgrep chromium > /dev/null || break; sleep 0.5; done; true").catch(() => undefined);
    if (!(await this.save())) return false;
    await this.container.destroy();
    return true;
  }

  /** Tells the platform the machine is still in use, so its own idle stop does not cut a run short. */
  async keepAwake(): Promise<void> {
    await this.container.setInactivityTimeout(SAFETY_MS);
  }

  /** Like `run`, for output that is read as bytes. */
  async bytes(command: string[]): Promise<Uint8Array> {
    const process = await this.container.exec(command, { cwd: WORKSPACE, env: this.env(), user: USER, stderr: "ignore" });
    return new Uint8Array((await process.output()).stdout);
  }

  /** Back to the base image. The workspace comes back from R2 on the next wake; installed software does not. */
  async reset(): Promise<void> {
    if (this.running) {
      await this.backup().catch((cause) => this.#note("error", `Workspace backup failed before reset: ${errorText(cause)}`));
      await this.container.destroy();
    }
    this.#save({ snapshot: null, origin: null });
  }

  /** Stops the machine and deletes everything it kept in R2. Snapshots cannot be deleted; they expire after 30 days. */
  async remove(): Promise<void> {
    if (this.running) await this.container.destroy().catch(() => undefined);
    const bucket = this.#env.WORKSPACES;
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix: `h/${this.#id}/`, cursor });
      if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }

  #store(): DirectoryBackup {
    return (this.#backups ??= new DirectoryBackup(this.container, this.#ctx.exports.DirectoryBackupGateway, { binding: "WORKSPACES", prefix: `h/${this.#id}/backups/` }));
  }

  #save(patch: Partial<MachineState>): void {
    setMeta(this.#sql, "machine", { ...this.state, ...patch });
  }

  /** Backups and snapshots read the disk, so they never overlap. */
  #exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#disk.then(work, work);
    this.#disk = next.catch(() => undefined);
    return next;
  }
}
