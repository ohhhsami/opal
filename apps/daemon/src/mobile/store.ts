// What this Mac keeps for its phones, in mobile.json beside its keys, owner-only: its host key and each phone it
// admitted, with the push key only that phone has. plan/57-phone-app.md, "Keys".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { idOf } from "@egg/schema/mobile";
import { newHostKey, readHostKey } from "@egg/schema/mobile-seal";

export type KeptPhone = { id: string; pub: string; name: string; added: number; push: string };
type File = { host?: { pub: string; kept: string }; phones?: KeptPhone[] };
export type HostKey = { key: CryptoKey; pub: string; mac: string };

export class MobileStore {
  #path: string;
  #dir: string;
  #host: Promise<HostKey> | null = null;

  constructor(dir: string) { this.#dir = dir; this.#path = join(dir, "mobile.json"); }

  #read(): File {
    try { return existsSync(this.#path) ? JSON.parse(readFileSync(this.#path, "utf8")) as File : {}; } catch { return {}; }
  }
  #write(file: File): void {
    mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
    writeFileSync(this.#path, JSON.stringify(file, null, 2), { mode: 0o600 });
  }

  /** Made the first time it is asked for, then the same for as long as this Mac keeps the file. */
  host(): Promise<HostKey> {
    this.#host ??= (async () => {
      const file = this.#read();
      if (file.host) return { key: await readHostKey(file.host.kept), pub: file.host.pub, mac: await idOf(file.host.pub) };
      const made = await newHostKey();
      this.#write({ ...this.#read(), host: { pub: made.pub, kept: made.kept } });
      return { key: made.key, pub: made.pub, mac: await idOf(made.pub) };
    })();
    return this.#host;
  }

  phones(): KeptPhone[] { return this.#read().phones ?? []; }
  phone(id: string): KeptPhone | null { return this.phones().find((p) => p.id === id) ?? null; }
  add(phone: KeptPhone): void {
    const file = this.#read();
    this.#write({ ...file, phones: [...(file.phones ?? []).filter((p) => p.id !== phone.id), phone] });
  }
  drop(id: string): boolean {
    const file = this.#read();
    const phones = file.phones ?? [];
    if (!phones.some((p) => p.id === id)) return false;
    this.#write({ ...file, phones: phones.filter((p) => p.id !== id) });
    return true;
  }
}
