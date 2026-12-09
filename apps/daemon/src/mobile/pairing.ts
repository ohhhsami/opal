// Adding a phone: a one-use code in a QR, the phone's key passed up by the room, and the owner pressing on the Mac
// the number the phone shows, out of three. A wrong press refuses that phone and ends the code.
// plan/57-phone-app.md, "Pairing".
import { codeHash, idOf, PAIR_MS, pairLink, pairNumber, randomB64u } from "@egg/schema/mobile";

export type Asked = { pair: string; pub: string; name: string; number: number; choices: number[] };
export type Open = { code: string; until: number; link: string; asked: Asked | null };
/** What Opal's page shows while a phone is being added. Never the number itself: the owner reads it off the phone. */
export type PairingView = { link: string; until: number; asking: { name: string; choices: number[] } | null };

/** The right number and two others, all different, in a random order. */
export function choicesFor(number: number, random: () => number = Math.random): number[] {
  const out = new Set([number]);
  while (out.size < 3) out.add(10 + Math.floor(random() * 90));
  return [...out].sort(() => random() - 0.5);
}

export class Pairing {
  #open: Open | null = null;
  readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }

  view(): PairingView | null {
    const open = this.current();
    return open ? { link: open.link, until: open.until, asking: open.asked ? { name: open.asked.name, choices: open.asked.choices } : null } : null;
  }

  current(): Open | null {
    if (this.#open && this.#open.until + 60_000 < this.now()) this.#open = null;
    return this.#open;
  }

  /** A new code, in place of any before. What the room is told: the code's hash and its time. */
  async start(room: string, hostPub: string): Promise<{ open: Open; hash: string }> {
    const code = randomB64u(16);
    this.#open = { code, until: this.now() + PAIR_MS, link: pairLink(room, hostPub, code), asked: null };
    return { open: this.#open, hash: await codeHash(code) };
  }

  /** A phone gave the code. Null when there is no code it could be for, or one is already being answered. */
  async asked(hostPub: string, pair: string, pub: string, name: string): Promise<Asked | null> {
    const open = this.current();
    if (!open || open.asked || open.until < this.now()) return null;
    const number = await pairNumber(hostPub, pub, open.code);
    open.asked = { pair, pub, name, number, choices: choicesFor(number) };
    return open.asked;
  }

  /** The owner pressed a number. The code is over either way. */
  async press(n: number): Promise<{ admit: true; pair: string; pub: string; name: string; device: string } | { admit: false; pair: string } | null> {
    const asked = this.current()?.asked;
    if (!asked) return null;
    this.#open = null;
    return n === asked.number ? { admit: true, pair: asked.pair, pub: asked.pub, name: asked.name, device: await idOf(asked.pub) } : { admit: false, pair: asked.pair };
  }

  end(): void { this.#open = null; }
}
