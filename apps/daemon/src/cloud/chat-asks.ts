// A change that waits for the owner's yes on this Mac is also asked in their main channel, with numbered options.
// The number they send back decides it here, and what they add after the number goes with it as their comment.
// The card is sent by the worker, which holds the channels. Design: plan/23-channels.md.
import { assistantName, type ChannelAnswer, type ChannelAsk, type Proposal } from "@egg/schema";
import { answerProposal } from "../http/answers.ts";
import type { Services } from "../services.ts";

/** The answers on a card, in the order of their numbers. "Always" only where the app offers it too. */
export function optionsFor(p: Proposal): string[] {
  if (p.kind === "world-post") return ["Post", "Skip"];
  const always = (p.kind === "data-ops" || p.kind === "definition") && !!(p.payload as { asks?: string[] } | null)?.asks?.length;
  return always ? ["Accept", "Always", "Decline"] : ["Accept", "Decline"];
}

export function askFor(p: Proposal, by: string): ChannelAsk {
  const title = p.title.trim().slice(0, 120) || "A change";
  if (p.kind === "world-post") return { id: p.id, title, text: postAsk(p, by), options: optionsFor(p) };
  // Anything but a post may need looking at before a yes: the card offers a private link to it in Opal (plan/52-private-links.md).
  return { id: p.id, title, text: `${by} asks: ${title}${p.why.trim() ? `\n${p.why.trim().slice(0, 600)}` : ""}`, options: optionsFor(p), link: true };
}

/** A post for the world is asked with every word of it: what the owner passes is exactly what goes up. A remark after the number is something to leave out. */
function postAsk(p: Proposal, by: string): string {
  const d = p.payload as { kind: "post" | "reply"; form?: string; title?: string; body: string; to?: { title: string; by: string } };
  const head = d.kind === "post" ? `${by} would post this ${d.form} to the world:\n${d.title}` : `${by} would reply to "${d.to?.title}" by ${d.to?.by}, in the world:`;
  return `${head}\n\n${d.body}`.slice(0, 1200);
}

export class ChatAsks {
  private s: Services;
  /** What was sent to the chat and is still waiting. */
  private sent = new Set<string>();
  constructor(services: Services) {
    this.s = services;
    services.egg.stream.subscribe((ev) => { if (ev.type === "proposal") void this.saw(ev.proposal).catch(() => undefined); });
  }

  private get on(): boolean { return this.s.phone.on && this.s.reach.begun; }

  private async saw(p: Proposal): Promise<void> {
    if (p.status === "waiting") {
      if (!this.on || this.sent.has(p.id)) return;
      this.sent.add(p.id);
      const by = assistantName(this.s.egg.definition.hatchlings[p.hatchling]);
      const { sent } = await this.s.reach.call<{ sent: boolean }>("POST", "/channels/ask", { ...askFor(p, by), mac: this.s.phone.mac() });
      if (!sent) this.sent.delete(p.id);
    } else if (this.sent.delete(p.id)) {
      // Answered in Egg: its number in the chat means nothing now.
      await this.s.reach.call("DELETE", `/channels/ask/${p.id}`);
    }
  }

  /** What the owner answered in the chat to this Mac's cards: another Mac's are left for it. Each answer is given once, so one that cannot go in is said back to them. */
  async take(): Promise<void> {
    if (!this.on) return;
    const { answers = [] } = await this.s.reach.call<{ answers?: ChannelAnswer[] }>("POST", "/channels/answers", { mac: this.s.phone.mac() });
    for (const a of answers) {
      const p = this.s.proposals.get(a.id);
      const label = p ? optionsFor(p)[a.option] : undefined;
      this.sent.delete(a.id);
      if (!p || !label) continue;
      try {
        await answerProposal(this.s, a.id, label !== "Decline" && label !== "Skip", a.remark || undefined, label === "Always");
      } catch (e) {
        await this.s.phone.tell(`${p.title}: ${(e as Error).message.slice(0, 160)}`).catch(() => undefined);
      }
    }
  }
}
