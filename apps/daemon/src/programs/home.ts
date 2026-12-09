// Where the kept programs live (plan/54-kept-programs.md). Apart from config.ts, so the sign-in terminals can ask
// which Claude Code to start without fixing the workspace and keys folders before a test names its own.
// Outside `~/.egg`, which helpers' sandbox may not read, since helpers run these programs.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const IN_USE = existsSync(join(ROOT, ".egg-in-use"));

export const PROGRAMS_DIR = process.env.EGG_PROGRAMS_DIR ?? (!IN_USE ? join(ROOT, ".staging", "programs")
  : process.platform === "darwin" ? join(homedir(), "Library", "Application Support", "Opal", "programs")
  : join(process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"), "opal", "programs"));
