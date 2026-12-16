// Logins (plan/47-logins.md): a site's session the owner saved by signing in in Opal's own Chrome on the Mac. Sealed
// in the worker. Never a password.
import { z } from "zod";

/** The most logins kept. */
export const LOGINS_MAX = 30;

/** Use the same host rules when selecting a helper and when its cloud browser visits a site. */
export function hostMatches(pattern: string, host: string): boolean {
  const p = pattern.trim().toLowerCase();
  const h = host.toLowerCase();
  if (!p) return false;
  if (p === "*") return true;
  if (p.startsWith("*.")) return h.endsWith(p.slice(1)) && h.length > p.length - 1;
  return h === p || h.endsWith(`.${p}`);
}
/** The most a session may weigh, as JSON. */
export const SESSION_MAX = 512 * 1024;

/** The site as the owner typed it, as a bare host: "https://www.Amazon.fr/x" is "amazon.fr". Null when it is not one. */
export function siteOf(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  if (host.length > 120 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || /^\d+(\.\d+)+$/.test(host)) return null;
  return host;
}

/** The domain a host's cookies are usually set on: "www.shop.co.uk" is "shop.co.uk". */
export function domainOf(host: string): string {
  const labels = host.replace(/^\./, "").split(".");
  const two = labels.slice(-2);
  const short = labels.length > 2 && two[0]!.length <= 3 && two[1]!.length === 2;
  return labels.slice(short ? -3 : -2).join(".");
}

/** Whether a cookie set on `domain` belongs to one of a login's domains. */
export const inDomains = (domain: string, domains: readonly string[]): boolean => {
  const d = domain.replace(/^\./, "").toLowerCase();
  return domains.some((x) => d === x || d.endsWith(`.${x}`));
};

export const LoginCookie = z.object({
  name: z.string().max(4096), value: z.string().max(8192), domain: z.string().max(253), path: z.string().max(1024),
  expires: z.number(), httpOnly: z.boolean(), secure: z.boolean(), sameSite: z.enum(["Strict", "Lax", "None"]),
});
export type LoginCookie = z.infer<typeof LoginCookie>;
/** What is kept of a sign-in: Playwright's storage state, cut to the login's domains. */
export const LoginSession = z.object({
  /** Only in the sealed session. Identifies the verified Google account across browser challenges (E9). */
  googleAccount: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  cookies: z.array(LoginCookie).max(400),
  origins: z.array(z.object({ origin: z.string().max(300), localStorage: z.array(z.object({ name: z.string().max(1024), value: z.string().max(65536) })).max(400) })).max(20),
});
export type LoginSession = z.infer<typeof LoginSession>;
/** The Mac saving a site's session. */
export const LoginPut = z.strictObject({ renewing: z.string().max(40).optional(), domains: z.array(z.string().max(253)).min(1).max(4), session: LoginSession });
export type LoginPut = z.infer<typeof LoginPut>;

/** What may be shown of a login: never the session. `at`: when it was last saved. */
/** A renewal keeps the original manual sign-in version in binding. */
export type LoginShown = { binding?: string; site: string; domains: string[]; at: string };
export type LoginsState = { logins: LoginShown[] };
/** Website logins in Settings, Apps: the sites kept, the site whose window is open on the Mac, and why the last save did not keep. */
export type LoginsView = LoginsState & { cloud: boolean; open: string | null; failed: string | null };

/** Only the parts of a session on the login's domains. */
export function sessionFor(state: LoginSession, domains: readonly string[]): LoginSession {
  const host = (origin: string) => { try { return new URL(origin).hostname; } catch { return ""; } };
  return {
    ...(state.googleAccount && domains.some(d => inDomains(d, ["google.com"])) ? { googleAccount: state.googleAccount } : {}),
    cookies: state.cookies.filter((c) => inDomains(c.domain, domains)),
    origins: state.origins.filter((o) => inDomains(host(o.origin), domains) && o.localStorage.length > 0).slice(0, 20),
  };
}

/** The action on the approval card. Answered once or not at all, like a payment. */
export const loginAction = (site: string): string => `Sign in to ${site.slice(0, 60)}`;

/** Keep the stored approval action stable. The owner is authorizing use of a saved session (E9, E16). */
export function approvalLabel(action: string): string {
  return action.replace(/^Sign in to ([a-z0-9.-]+)$/, "Use saved sign-in for $1");
}
