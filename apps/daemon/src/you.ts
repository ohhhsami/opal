// What the owner is called: the name they gave in setup (plan/48-onboarding.md), else this computer's account.
// The short account name wins when it is the start of the full first name (theo for Theodore), since that is
// what the owner chose to be called here.
import { execFile } from "node:child_process";
import { userInfo } from "node:os";
import { promisify } from "node:util";
import { loadSettings } from "./config.ts";

/** The name the owner gave, else the one this computer has for them. */
export const called = async (): Promise<string | null> => loadSettings().owner?.trim() || (await ownerName());

let known: Promise<string | null> | null = null;

export function ownerName(): Promise<string | null> {
  known ??= look().catch(() => null);
  return known;
}

async function look(): Promise<string | null> {
  const short = userInfo().username;
  const full = process.platform === "darwin" ? (await promisify(execFile)("id", ["-F"], { timeout: 2000 })).stdout.trim() : "";
  return pick(short, full);
}

export function pick(short: string, full: string): string | null {
  const first = full.split(/\s+/)[0] ?? "";
  const plain = /^[a-z]+$/i.test(short) ? short : "";
  const name = plain && first.toLowerCase().startsWith(plain.toLowerCase()) ? plain : first || plain;
  return name ? name[0]!.toUpperCase() + name.slice(1) : null;
}
