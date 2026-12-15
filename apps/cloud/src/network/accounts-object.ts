// The one object that holds every account: names, passkeys, link codes and who owns which published thing.
// Sessions are signed tokens, so nothing that is read often comes here.
import { DurableObject } from "cloudflare:workers";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { Account } from "@egg/schema";
import type { Sql } from "../store/sql.ts";
import { accountById, accountByName, addAccount, approveLink, bumpCounter, disown, disownWorld, endSessions, keepChallenge, mayTry, migrateAccounts, nameTaken, own, ownedBy, ownedSource, ownedWorlds, ownWorld, passkey, sessionLive, startLink, takeChallenge, takeLink, type Owned } from "./accounts.ts";
import { randomId } from "./token.ts";
import type { CreatureDoc } from "@egg/schema/creature";
import { computerUsage, countComputer, dropComputer, migrateComputers, MOST_COMPUTERS } from "./computers.ts";
import { dropFigure, figure, figuresOf, keepFigure, lookOf, migrateFigures, ownerOf, setLook, type Kept } from "../figures/store.ts";

const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const challengeOf = (response: { response?: { clientDataJSON?: string } }): string => {
  try {
    return (JSON.parse(new TextDecoder().decode(unb64url(response.response?.clientDataJSON ?? ""))) as { challenge?: string }).challenge ?? "";
  } catch {
    return "";
  }
};

const MOST_WORLDS = 50;
export type Answer<T> = { ok: true; value: T } | { ok: false; error: string };
const no = (error: string): { ok: false; error: string } => ({ ok: false, error });

export class Accounts extends DurableObject<Env> {
  #sql: Sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#sql = { exec: (query, ...params) => ctx.storage.sql.exec(query, ...(params as SqlStorageValue[])).toArray() as never[] };
    migrateAccounts(this.#sql);
    migrateFigures(this.#sql);
    migrateComputers(this.#sql);
  }

  async registerOptions(name: string, origin: string, from: string): Promise<Answer<unknown>> {
    if (!mayTry(this.#sql, `new:${from}`, 10, new Date())) return no("Too many tries. Wait a few minutes");
    if (accountByName(this.#sql, name)) return no("That name is taken");
    const id = `a_${randomId(12)}`;
    const options = await generateRegistrationOptions({
      rpName: "Opal", rpID: new URL(origin).hostname, userName: name, userID: new TextEncoder().encode(id) as Uint8Array<ArrayBuffer>, attestationType: "none",
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    keepChallenge(this.#sql, options.challenge, { name, account: id }, new Date());
    return { ok: true, value: options };
  }

  async registerVerify(response: never, origin: string): Promise<Answer<Account>> {
    const kept = takeChallenge(this.#sql, challengeOf(response), new Date());
    if (!kept?.name || !kept.account) return no("Try again");
    if (accountByName(this.#sql, kept.name)) return no("That name is taken");
    try {
      const checked = await verifyRegistrationResponse({ response, expectedChallenge: challengeOf(response), expectedOrigin: origin, expectedRPID: new URL(origin).hostname, requireUserVerification: true });
      if (!checked.verified || !checked.registrationInfo) return no("That passkey was not accepted");
      const c = checked.registrationInfo.credential;
      const account = { id: kept.account, name: kept.name };
      addAccount(this.#sql, account, { id: c.id, publicKey: b64url(c.publicKey), counter: c.counter, transports: c.transports ?? [] }, new Date());
      return { ok: true, value: account };
    } catch (e) {
      return no((e as Error).message.slice(0, 200));
    }
  }

  async loginOptions(origin: string, from: string): Promise<Answer<unknown>> {
    if (!mayTry(this.#sql, `in:${from}`, 30, new Date())) return no("Too many tries. Wait a few minutes");
    const options = await generateAuthenticationOptions({ rpID: new URL(origin).hostname, userVerification: "required" });
    keepChallenge(this.#sql, options.challenge, {}, new Date());
    return { ok: true, value: options };
  }

  async loginVerify(response: never, origin: string): Promise<Answer<Account>> {
    const id = (response as { id?: string }).id ?? "";
    const key = passkey(this.#sql, id);
    if (!takeChallenge(this.#sql, challengeOf(response), new Date()) || !key) return no("No account for that passkey");
    try {
      const checked = await verifyAuthenticationResponse({
        response, expectedChallenge: challengeOf(response), expectedOrigin: origin, expectedRPID: new URL(origin).hostname, requireUserVerification: true,
        credential: { id: key.id, publicKey: unb64url(key.publicKey), counter: key.counter, transports: key.transports as never },
      });
      if (!checked.verified) return no("That passkey was not accepted");
      bumpCounter(this.#sql, key.id, checked.authenticationInfo.newCounter);
      const account = accountById(this.#sql, key.account);
      return account ? { ok: true, value: account } : no("No account for that passkey");
    } catch (e) {
      return no((e as Error).message.slice(0, 200));
    }
  }

  linkStart(secretHash: string, port: number, from: string): string | null {
    if (!mayTry(this.#sql, `link:${from}`, 30, new Date())) return null;
    const code = randomId(16);
    startLink(this.#sql, code, secretHash, port, new Date());
    return code;
  }
  linkApprove(code: string, account: string, grantHash: string): number | null { return approveLink(this.#sql, code, account, grantHash, new Date()); }
  linkTake(code: string, secretHash: string, grantHash: string): Account | null { return takeLink(this.#sql, code, secretHash, grantHash, new Date()); }

  /** Whether a session made at `issued` still counts. Asked before anything is changed, not for reading. */
  live(account: string, issued: number): boolean { return sessionLive(this.#sql, account, issued); }
  endSessions(account: string): void { endSessions(this.#sql, account, new Date()); }

  /** A guest's name that is an account's, written bare (see world/guard.ts). */
  nameTaken(bare: string): boolean { return nameTaken(this.#sql, bare); }
  named(names: string[]): string[] { return names.filter((name) => accountByName(this.#sql, name)); }
  owned(account: string): Owned[] { return ownedBy(this.#sql, account); }
  reserve(account: string, source: string, candidate: string): string {
    return this.ctx.storage.transactionSync(() => {
      const existing = ownedSource(this.#sql, account, source);
      if (existing) return existing;
      own(this.#sql, account, candidate, source, new Date());
      return candidate;
    });
  }
  ownedSource(account: string, source: string): string | null { return ownedSource(this.#sql, account, source); }
  own(account: string, site: string, source: string): void { own(this.#sql, account, site, source, new Date()); }
  disown(account: string, site: string): void { disown(this.#sql, account, site); }

  /** Worlds of an account's own: at most this many. False when there is no room for another. */
  ownWorld(account: string, world: string): boolean { return ownWorld(this.#sql, account, world, MOST_WORLDS, new Date()); }
  disownWorld(account: string, world: string): void { disownWorld(this.#sql, account, world); }

  /** A helper's computer on the shared worker, counted against the account (computers.ts). False when there is no room. */
  computer(account: string, object: string): boolean { return this.ctx.storage.transactionSync(() => countComputer(this.#sql, account, object, MOST_COMPUTERS, new Date())); }
  computers(account: string, copy: string) { return computerUsage(this.#sql, account, copy); }
  computerGone(account: string, object: string): void { dropComputer(this.#sql, account, object); }
  ownedWorlds(account: string): string[] { return ownedWorlds(this.#sql, account); }

  /** A person's own figures (plan/37-creatures.md) and the reference they wear. */
  figuresMine(account: string): { figures: CreatureDoc[]; look: string } { return { figures: figuresOf(this.#sql, account), look: lookOf(this.#sql, account) }; }
  figure(id: string): CreatureDoc | null { return figure(this.#sql, id); }
  /** `id` null: a new figure, under an id nobody has. */
  keepFigure(account: string, id: string | null, raw: unknown): Kept {
    let at = id;
    while (at === null || (id === null && ownerOf(this.#sql, at) !== null)) at = randomId(16);
    return keepFigure(this.#sql, account, at, raw, new Date());
  }
  dropFigure(account: string, id: string): boolean { return dropFigure(this.#sql, account, id); }
  setLook(account: string, look: unknown): string { return setLook(this.#sql, account, look); }
  ownsFigure(account: string, id: string): boolean { return ownerOf(this.#sql, id) === account; }
}
