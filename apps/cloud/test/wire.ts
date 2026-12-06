// Two ends of a socket, for tests: what one sends the other hears, and closing one closes both.
import type { Wire } from "../src/links/relay.ts";

export type End = Wire & { heard: unknown[]; closed: boolean };

class Side {
  heard: unknown[] = [];
  closed = false;
  other: Side | null = null;
  readonly #message: ((event: { data: unknown }) => void)[] = [];
  readonly #close: (() => void)[] = [];

  send(data: unknown): void {
    if (this.closed) throw new Error("closed");
    const copy = typeof data === "string" ? data : new Uint8Array(data as Uint8Array).slice().buffer;
    this.other!.hear(copy);
  }

  hear(data: unknown): void {
    this.heard.push(data);
    for (const listener of [...this.#message]) listener({ data });
  }

  close(): void {
    for (const side of [this, this.other!]) side.shut();
  }

  shut(): void {
    if (this.closed) return;
    this.closed = true;
    for (const listener of [...this.#close]) listener();
  }

  addEventListener(type: string, listener: never): void {
    if (type === "message") this.#message.push(listener);
    if (type === "close") this.#close.push(listener);
  }
}

export function pair(): [End, End] {
  const a = new Side();
  const b = new Side();
  a.other = b;
  b.other = a;
  return [a as unknown as End, b as unknown as End];
}
