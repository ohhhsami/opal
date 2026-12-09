// This Mac's phones: its room socket, pairing, one sealed channel per phone that is talking to it, and sealed pushes.
// The socket is open only while a phone is paired or a code is open. plan/57-phone-app.md.
import { b64u, type HostDown, type Push } from "@egg/schema/mobile";
import { sealPush } from "@egg/schema/mobile-seal";
import { Channel } from "./channel.ts";
import { Pairing, type PairingView } from "./pairing.ts";
import { RoomSocket, type RoomSocketDeps } from "./room-socket.ts";
import { MobileStore } from "./store.ts";

export type MobileDeps = {
  dir: string;
  network(): string | null;
  base(): string | null;
  now?(): number;
  connect?: RoomSocketDeps["connect"];
  ask?: typeof fetch;
};
export type PhonesView = { room: string | null; online: boolean; phones: { id: string; name: string; added: number }[]; pairing: PairingView | null };

export class Mobile {
  readonly store: MobileStore;
  readonly socket: RoomSocket;
  #d: MobileDeps;
  #pairing: Pairing;
  #sessions = new Map<string, Channel>();
  #endPair: ReturnType<typeof setTimeout> | null = null;
  /** The open code's hash, said again whenever the socket opens anew. */
  #pendingHash: { hash: string; until: number } | null = null;

  constructor(deps: MobileDeps) {
    this.#d = deps;
    this.store = new MobileStore(deps.dir);
    this.#pairing = new Pairing(deps.now ?? Date.now);
    this.socket = new RoomSocket({ network: deps.network, host: () => this.store.host(), heard: (down) => void this.#heard(down), now: deps.now, connect: deps.connect });
  }

  /** Opens the room socket if a phone is paired. Nothing is made or asked while there is none. */
  start(): void { this.#want(); }
  stop(): void {
    this.#pairing.end();
    this.#sessions.clear();
    if (this.#endPair) clearTimeout(this.#endPair);
    this.socket.want(false);
  }

  async view(): Promise<PhonesView> {
    return {
      room: this.store.phones().length || this.#pairing.current() ? await this.socket.room() : null,
      online: this.socket.open,
      phones: this.store.phones().map(({ id, name, added }) => ({ id, name, added })),
      pairing: this.#pairing.view(),
    };
  }

  /** A code for the QR. The room hears its hash once the socket is open. */
  async pair(): Promise<PairingView> {
    const room = await this.socket.room();
    if (!room) throw new Error("No network to reach this Mac through");
    const host = await this.store.host();
    const { open, hash } = await this.#pairing.start(room, host.pub);
    this.#pendingHash = { hash, until: open.until };
    this.#want();
    this.socket.send({ t: "pair", hash, until: open.until });
    if (this.#endPair) clearTimeout(this.#endPair);
    this.#endPair = setTimeout(() => { this.#pairing.current(); this.#pendingHash = null; this.#want(); }, open.until - (this.#d.now ?? Date.now)() + 61_000);
    return this.#pairing.view()!;
  }

  /** The owner pressed a number. True when the phone was added. */
  async press(n: number): Promise<boolean> {
    const pressed = await this.#pairing.press(n);
    this.#pendingHash = null;
    if (!pressed) return false;
    if (!pressed.admit) { this.socket.send({ t: "refuse", pair: pressed.pair }); this.#want(); return false; }
    this.store.add({ id: pressed.device, pub: pressed.pub, name: pressed.name, added: (this.#d.now ?? Date.now)(), push: b64u(crypto.getRandomValues(new Uint8Array(32))) });
    this.socket.send({ t: "admit", pair: pressed.pair, device: pressed.device });
    return true;
  }

  /** The phone can no longer reach this Mac: the room forgets it and every ticket it holds. */
  forget(id: string): boolean {
    if (!this.store.drop(id)) return false;
    this.socket.send({ t: "forget", device: id });
    for (const [s, channel] of this.#sessions) if (channel.phoneId === id) { this.#sessions.delete(s); this.socket.send({ t: "leave", s }); }
    this.#want();
    return true;
  }

  /** A push for every phone, sealed so only it can open it. Kept by the room until the phone asks. */
  async push(push: Omit<Push, "at">): Promise<number> {
    const host = await this.store.host();
    let sent = 0;
    for (const phone of this.store.phones()) {
      const blob = await sealPush(phone.push, host.mac, phone.id, { ...push, at: (this.#d.now ?? Date.now)() });
      if (this.socket.send({ t: "push", device: phone.id, blob })) sent++;
    }
    return sent;
  }

  #want(): void { this.socket.want(this.store.phones().length > 0 || !!this.#pairing.current()); }

  async #heard(down: HostDown): Promise<void> {
    switch (down.t) {
      case "hello": {
        // Phones forgotten while the room could not hear it are forgotten there now.
        const kept = new Set(this.store.phones().map((p) => p.id));
        for (const device of down.devices) if (!kept.has(device)) this.socket.send({ t: "forget", device });
        if (this.#pendingHash) this.socket.send({ t: "pair", ...this.#pendingHash });
        return;
      }
      case "asked": {
        const host = await this.store.host();
        if (!(await this.#pairing.asked(host.pub, down.pair, down.pub, down.name))) this.socket.send({ t: "refuse", pair: down.pair });
        return;
      }
      case "join": {
        const host = await this.store.host();
        const s = down.s;
        this.#sessions.set(s, new Channel({
          host, phone: this.store.phone(down.device), base: this.#d.base, ask: this.#d.ask,
          say: (m) => this.socket.send({ t: "to", s, m }),
          end: () => { this.#sessions.delete(s); this.socket.send({ t: "leave", s }); },
        }));
        return;
      }
      case "from":
        await this.#sessions.get(down.s)?.heard(down.m);
        return;
      case "leave":
        this.#sessions.delete(down.s);
        return;
      case "ice":
        return;
    }
  }
}
