// Phone calls, as this Mac sees them. The calls live in the cloud worker, which holds each one's voice time. This
// side reads them when a call begins or ends and when Egg wakes: the voice time goes in the ledger, one row per
// call, and the first hatchling stands in a booth for as long as the owner is on the line. It also gives the
// hatchlings here their `call_owner` tool. Design: plan/40-calls.md.
import { PHONE_HATCHLING, type CallRecord, type CallRung, type Hatchling } from "@egg/schema";
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";
import type { Services } from "../services.ts";
import { voicePrice } from "../spend/prices.ts";

export class CallLog {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  /** A nudge said a call changed, or Egg woke. What is true is always read, never taken from the nudge. */
  async refresh(): Promise<void> {
    if (!this.s.cloud.connected) return;
    const { calls = [] } = await this.s.cloud.call<{ calls?: CallRecord[] }>("GET", "/calls");
    this.seen(calls);
  }

  seen(calls: CallRecord[]): void {
    for (const c of calls) if (c.state === "ended") this.count(c);
    // The owner on the line: the first hatchling answers the phone. A call to a contact has the booth of its message.
    const owner = calls.find((c) => c.who === "owner" && c.state !== "ended");
    // Named as the lines of the call will name them, so there is one booth and not two.
    this.s.phone.calls.phone(owner ? { name: this.s.phone.calls.owner(), dir: owner.dir } : null);
  }

  /** One row for the voice's seconds and one for what its helper used. Written again, a row is replaced, never added. */
  private count(c: CallRecord): void {
    const at = new Date(c.endedAt ?? c.at);
    const where = { kind: "voice" as const, billed: "key" as const, hatchling: PHONE_HATCHLING, at };
    if (c.seconds > 0) this.s.spend.add({ ...where, key: `call:${c.id}`, model: c.model, seconds: c.seconds, usd: voicePrice(c.seconds, false) });
    if (c.helper) this.s.spend.add({ ...where, key: `call:${c.id}:helper`, model: c.helper.model, input: c.helper.input, output: c.helper.output, cacheRead: c.helper.cached });
  }

  /** A hatchling on this Mac rings the owner's phone. */
  async ring(h: Hatchling, text: string): Promise<CallRung> {
    if (!this.s.cloud.connected) return { ok: false, error: "No phone is paired." };
    return this.s.cloud.call<CallRung>("POST", "/calls", { hatchling: h.id, ...(h.name ? { by: h.name.slice(0, 60) } : {}), text: text.trim().slice(0, 600) });
  }
}

/** What a run on this Mac calls to ring the owner. A call interrupts, so it is for when they asked or it cannot wait. */
export function callTool(s: Services, h: Hatchling): EggTool {
  return {
    name: "call_owner", label: () => "ringing your phone",
    description: "Ring the owner's phone and say one line when they pick up. Only when the owner asked to be called, or something cannot wait: a call interrupts them. At most three a day across all hatchlings. After the line it is an ordinary call with the first hatchling. You get ringing or why not; do not wait for it.",
    shape: { text: z.string().min(1).max(600) },
    handler: async (a) => {
      if (typeof a.text !== "string" || !a.text.trim()) return "text: say what to tell them when they pick up.";
      const rung = await s.phone.callLog.ring(h, a.text).catch((e: Error) => ({ ok: false as const, error: e.message.slice(0, 160) }));
      return rung.ok ? "Ringing." : rung.error;
    },
  };
}
