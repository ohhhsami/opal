// One hatchling's virtual computer: wake, build or restore, run commands, save, sleep. Stopping a machine clears
// its disk, so what matters is kept in a snapshot (the whole disk) and a backup (the workspace).
import { errorText } from "../http.ts";
import { INTERNAL_HOST } from "../net/policy.ts";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";
import { openedLogins } from "../store/browser-logins.ts";
import { archiveCommand, type BackupRecord, streamToR2, unpackCommand } from "./backup.ts";
import { BACKUP_EXCLUDE, BIN, BOOTSTRAP, BUILD_LOG, EGG_DIR, ENTRYPOINT, FIRST_ENTRYPOINT, LIBRARY, MANAGED_IMAGE, USER, WORKSPACE, machineEnv } from "./env.ts";
import { buildFailure } from "./build-log.ts";
import { IMAGE_FILES, RECIPE } from "./image.ts";

/** The platform's own idle stop, as a safety net. The object normally saves and stops the machine itself, sooner. */
const SAFETY_MS = 30 * 60_000;
export const IDLE_MS = 10 * 60_000;
export const SNAPSHOT_EVERY_MS = 15 * 60_000;
/** The plain image and the recipe a machine was built with. A snapshot only serves the same pair. */
export const IMAGE_KEY = `${MANAGED_IMAGE}#${RECIPE}`;
const BUILD_LIMIT_MS = 25 * 60_000;
/** Written into a machine when its build starts: which files it was built from. */
const BUILT_FROM = "/opt/egg/built-from";

export type Origin = "running" | "snapshot" | "image+backup" | "image";
export type MachineState = {
  /** The image the disk was built from. A snapshot only restores onto the same image. */
  baseImage: string | null;
  snapshot: { id: string; size: number; at: string; image: string } | null;
  /** Workspace backups in R2, newest first. Two are kept. */
  backups: (BackupRecord & { at: string })[];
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
    const image = IMAGE_KEY;
    if (container.running) {
      await container.setInactivityTimeout(SAFETY_MS);
      // The object restarted while its machine was still being built: finish that before anything uses it.
      if (this.state.baseImage !== image) {
        await this.#finish(image);
        this.#save({ origin: "image" });
        this.touch();
        await this.woke("image");
        return "image";
      }
      this.touch();
      return "running";
    }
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
      await this.#boot({ image: MANAGED_IMAGE });
      await this.#build();
      const backup = state.backups[0];
      if (backup) {
        await this.#restore(backup);
        origin = "image+backup";
      }
      await this.run(["mkdir", "-p", LIBRARY, EGG_DIR]);
      if (state.baseImage) this.#note("note", "Rebuilt from the plain image and the workspace backup. Tools the helper installed itself need reinstalling.");
      await this.#finish(image, false);
    }
    this.#save({ origin });
    this.touch();
    await this.woke(origin);
    return origin;
  }

  /** Records that the machine is built, and snapshots it so the next start does not build again. */
  async #finish(image: string, build = true): Promise<void> {
    if (build) await this.#build();
    this.#save({ baseImage: image });
    await this.snapshot();
  }

  /**
   * Turns the plain image into a hatchling's computer: writes Egg's own files, then runs the build script
   * inside the machine. The script runs on its own there, so it survives this object restarting, and a
   * second call joins the build already under way instead of starting another. A machine that was running
   * while a newer worker was deployed was built from older files: it is brought up to date in place, with the
   * same script, so nothing the hatchling installed is lost.
   */
  async #build(): Promise<void> {
    // The plain image has no workspace yet, so nothing here may run from it.
    const at = { root: true, cwd: "/" } as const;
    const root = { cwd: "/", env: this.env(), stdout: "ignore", stderr: "ignore" } as const;
    const built = async () => (await this.run(["cat", "/run/egg-built"], at)).out.trim();
    const builtFrom = (await this.run(["cat", BUILT_FROM], at)).out.trim();
    if (builtFrom !== IMAGE_KEY) {
      // Built from other files, or never built. Either way the script runs from the start, with today's files.
      const before = builtFrom !== "" || (await built()) !== "";
      this.#note("note", before ? "Bringing the machine up to date. This takes a few minutes." : "Building the machine. The first time takes a few minutes.");
      await this.run(["rm", "-f", "/run/egg-building", "/run/egg-built"], at);
      for (const [path, content] of Object.entries(IMAGE_FILES)) await this.write(path, content, { root: true });
      await this.write(BUILT_FROM, IMAGE_KEY, { root: true });
    }
    if (!(await built())) {
      const start = `[ -e /run/egg-building ] || { touch /run/egg-building; nohup setsid bash -c 'bash ${BOOTSTRAP} > ${BUILD_LOG} 2>&1; echo $? > /run/egg-built' > /dev/null 2>&1 & }`;
      await (await this.container.exec(["bash", "-c", start], root)).exitCode;
    }
    const deadline = Date.now() + BUILD_LIMIT_MS;
    let code = await built();
    while (!code) {
      if (Date.now() > deadline) throw new Error("The machine took too long to build");
      await new Promise((r) => setTimeout(r, 5_000));
      await this.container.setInactivityTimeout(SAFETY_MS);
      code = await built();
    }
    if (code !== "0") {
      const log = (await this.run(["tail", "-n", "40", BUILD_LOG], at)).out.trim();
      // A failed build is tried again from the start next time.
      await this.run(["rm", "-f", "/run/egg-building", "/run/egg-built"], at);
      // The whole tail goes to the activity log. The error itself carries the lines that say why, since errors are kept short.
      this.#note("error", `Machine build log, last lines:\n${log.slice(-1800)}`);
      throw new Error(`The machine could not be built (exit ${code}): ${buildFailure(log)}`);
    }
    const trusted = await this.run([`${BIN}/egg-trust`], at);
    if (trusted.code !== 0) throw new Error(`The machine was built but could not be made ready: ${trusted.err.slice(-300)}`);
  }

  async #boot(from: { image: string } | { containerSnapshot: { id: string } }): Promise<void> {
    const container = this.container;
    const outbound = this.#ctx.exports.Outbound({ props: { hatchling: this.#id } });
    // Registered before the start so the interception certificate exists when the entrypoint trusts it.
    await container.interceptOutboundHttps("*", outbound);
    const common = { enableInternet: false, instance: this.#env.EGG_INSTANCE, env: this.env(), labels: { hatchling: this.#id } };
    // The plain image has none of Egg's files yet, so it starts with a one-line entry point of its own.
    container.start("image" in from ? { ...common, entrypoint: FIRST_ENTRYPOINT, image: from.image } : { ...common, entrypoint: ENTRYPOINT, containerSnapshot: from.containerSnapshot });
    // Named hosts first. The catch-all takes every host registered after it.
    await container.interceptOutboundHttp(INTERNAL_HOST, outbound);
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
  async run(command: string[], options: { root?: boolean; cwd?: string; stdin?: string } = {}): Promise<Output> {
    // Until the machine is built there is no workspace to run in.
    const cwd = options.cwd ?? (this.state.baseImage ? WORKSPACE : "/");
    // What goes on the input is never on the command line, where any program on the machine could read it.
    const stdin = options.stdin === undefined ? {} : { stdin: new Blob([options.stdin]).stream() };
    const process = await this.container.exec(command, { cwd, env: this.env(), ...stdin, ...(options.root ? {} : { user: USER }) });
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

  /** Writes a text file, creating its folder. As the hatchling's user unless `root`. */
  async write(path: string, content: string, options: { root?: boolean } = {}): Promise<void> {
    const process = await this.container.exec(["bash", "-c", 'mkdir -p "$(dirname "$1")" && cat > "$1"', "_", path], {
      cwd: "/", stdin: new Blob([content]).stream(), stdout: "ignore", env: this.env(), ...(options.root ? {} : { user: USER }),
    });
    const output = await process.output();
    if (output.exitCode !== 0) throw new Error(`${path} could not be written: ${text(output.stderr).slice(-200)}`);
  }

  /** Whether a path is a plain file, and how big. Null when there is nothing there. */
  async stat(path: string): Promise<{ file: boolean; size: number } | null> {
    const found = await this.run(["stat", "-c", "%F\t%s", path]);
    if (found.code !== 0) return null;
    const [kind, size] = found.out.trim().split("\t");
    return { file: kind === "regular file" || kind === "regular empty file", size: Number(size) };
  }

  /** A file's bytes, as they are read. */
  async read(path: string): Promise<ReadableStream<Uint8Array>> {
    const process = await this.container.exec(["cat", path], { env: this.env(), user: USER, stderr: "ignore" });
    if (!process.stdout) throw new Error(`${path} could not be read`);
    return process.stdout as ReadableStream<Uint8Array>;
  }

  /** Backs up /workspace to R2. This is the long-term copy and the floor when a snapshot is missing. */
  backup(): Promise<void> {
    return this.withDisk(async () => {
      if (openedLogins(this.#sql).length) throw new Error("A temporary website sign-in is still open");
      const key = `h/${this.#id}/backups/${Date.now()}.tar.zst`;
      const process = await this.container.exec(archiveCommand(WORKSPACE, BACKUP_EXCLUDE), { env: this.env(), user: USER, stderr: "ignore" });
      if (!process.stdout) throw new Error("The workspace could not be read");
      const size = await streamToR2(this.#env.WORKSPACES, key, process.stdout as ReadableStream<Uint8Array>);
      // tar exits 1 when a file changed while it was being read. The archive is still good.
      const code = await process.exitCode;
      if (code > 1) { await this.#env.WORKSPACES.delete(key).catch(() => undefined); throw new Error(`tar stopped with ${code}`); }
      const all = [{ key, size, at: new Date().toISOString() }, ...this.state.backups];
      this.#save({ backups: all.slice(0, 2) });
      for (const old of all.slice(2)) await this.#env.WORKSPACES.delete(old.key).catch(() => undefined);
    });
  }

  async #restore(backup: BackupRecord): Promise<void> {
    const kept = await this.#env.WORKSPACES.get(backup.key);
    if (!kept) { this.#note("error", "The workspace backup is missing from storage. Starting with an empty workspace."); return; }
    const process = await this.container.exec(unpackCommand(WORKSPACE), { stdin: kept.body, stdout: "ignore", env: this.env(), user: USER });
    const output = await process.output();
    if (output.exitCode !== 0) throw new Error(`The workspace could not be restored: ${text(output.stderr).slice(-200)}`);
  }

  /** Snapshots the whole disk: installed software and browser sign-ins. Beta, so a failure is noted, not fatal. */
  snapshot(): Promise<boolean> {
    return this.withDisk(async () => {
      if (openedLogins(this.#sql).length) return false;
      try {
        const taken = await this.container.snapshotContainer({ name: this.#id });
        const image = this.state.baseImage ?? IMAGE_KEY;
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
    if (openedLogins(this.#sql).length) return false;
    // A machine that never finished building holds nothing worth saving, and must not be kept up waiting for a save.
    if (!this.state.baseImage) {
      await this.container.destroy();
      return true;
    }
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

  #save(patch: Partial<MachineState>): void {
    setMeta(this.#sql, "machine", { ...this.state, ...patch });
  }

  /** An in-flight backup or snapshot must finish before browser cookies are installed. */
  withDisk<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#disk.then(work, work);
    this.#disk = next.catch(() => undefined);
    return next;
  }
}
