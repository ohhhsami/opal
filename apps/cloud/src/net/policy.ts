// What a machine may reach, and where vault values may be swapped in. Enforced in the worker, outside the machine.
import type { Scope } from "@egg/schema";

/** The machine reaches the worker itself here. It needs no public DNS and never leaves Cloudflare. */
export const INTERNAL_HOST = "egg.internal";

/**
 * Where an agent's own sign-in happens and is renewed. Every machine may reach these, whatever its allow list,
 * or an owner could not sign in on a hatchling that is kept off the internet.
 */
export const SIGN_IN_HOSTS = ["platform.claude.com", "claude.ai", "claude.com", "auth.openai.com", "chatgpt.com"];

export function hostMatches(pattern: string, host: string): boolean {
  const p = pattern.trim().toLowerCase();
  const h = host.toLowerCase();
  if (!p) return false;
  if (p === "*") return true;
  if (p.startsWith("*.")) return h.endsWith(p.slice(1)) && h.length > p.length - 1;
  return h === p || h.endsWith(`.${p}`);
}

export const parseHosts = (list: string | undefined): string[] => (list ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export type Verdict = { allow: true; why: "base" | "scope" } | { allow: false };

/** internet false: only the base hosts, for installs. true: anywhere. A list: those hosts and the base hosts. */
export function mayReach(host: string, internet: Scope["internet"], base: string[]): Verdict {
  if (base.some((p) => hostMatches(p, host))) return { allow: true, why: "base" };
  if (internet === true) return { allow: true, why: "scope" };
  if (Array.isArray(internet) && internet.some((p) => hostMatches(p, host))) return { allow: true, why: "scope" };
  return { allow: false };
}

const PLACEHOLDER = /\{\{vault:([A-Za-z0-9_]{1,64})\}\}/g;

/** Vault names a request asks for in its headers. The machine only ever holds the placeholder. */
export function vaultNamesIn(headers: Headers): string[] {
  const names = new Set<string>();
  headers.forEach((value) => {
    for (const m of value.matchAll(PLACEHOLDER)) names.add(m[1]!);
  });
  return [...names];
}

export type VaultValue = { name: string; value: string; hosts: string[] };

/** Swaps placeholders for values, only for secrets bound to this host. Anything else is refused, not sent as text. */
export function injectVault(headers: Headers, host: string, secrets: VaultValue[]): { headers: Headers; used: string[]; refused: string[] } {
  const out = new Headers(headers);
  const used = new Set<string>();
  const refused = new Set<string>();
  headers.forEach((value, key) => {
    if (!value.includes("{{vault:")) return;
    out.set(key, value.replace(PLACEHOLDER, (whole, name: string) => {
      const secret = secrets.find((s) => s.name === name && s.hosts.some((p) => hostMatches(p, host)));
      if (!secret) {
        refused.add(name);
        return whole;
      }
      used.add(name);
      return secret.value;
    }));
  });
  return { headers: out, used: [...used], refused: [...refused] };
}

/** A page visit, as opposed to the scripts and images a page pulls in. */
export const isPageVisit = (request: Request): boolean =>
  request.method === "GET" && (request.headers.get("sec-fetch-dest") === "document" || (request.headers.get("accept") ?? "").startsWith("text/html"));
