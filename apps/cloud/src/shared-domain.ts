// A dedicated host domain for inbound mail and a different browser origin per copy's private links.
// No copy can choose its From address, and a Mac never serves HTML on the account origin.
import { COPY_ID } from "@egg/schema";

export function sharedDomain(env: Env): string | null {
  const domain = (env as Env & { EGG_SHARED_DOMAIN?: string }).EGG_SHARED_DOMAIN?.trim().toLowerCase();
  return domain && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain) ? domain : null;
}

export const copyAddress = (domain: string, id: string): string => `opal-${id}@${domain}`;

export function mailCopy(domain: string | null, address: string): string | null {
  const id = address.toLowerCase().slice(5, 37);
  return domain && COPY_ID.test(id) && address.toLowerCase() === copyAddress(domain, id) ? id : null;
}

export function linkCopy(domain: string | null, host: string): string | null {
  const id = host.split(".")[0]!;
  return domain && COPY_ID.test(id) && host === `${id}.${domain}` ? id : null;
}
