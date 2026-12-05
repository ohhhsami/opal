// Made apart (plan/17-conversation.md): a game, a world, a figure or a body the owner asks for from the world or from
// a creature's Make. Each is a conversation of its own (a talk `m.<job>`) with the hatchling asked, apart from its
// threads and its helpers. The hatchling makes it itself, in a folder beside its own, with one memory for the job
// (runs/brief.ts, MAKING). Nothing here stops, pauses or steers its own work, hands work to a helper or calls the
// bus. The hatchling hears of it afterwards, as of work done beside it.
import { type BubbleAttachment, newId } from "@egg/schema";
import { shortTitle } from "./runs/topics.ts";
import type { Services } from "./services.ts";

export type MakeAsk = { job?: string; text: string; context?: string; hatchling?: string; title?: string; attachments?: BubbleAttachment[] };
type Job = { hatchling: string; title: string; context?: string };

const JOB = /^[A-Za-z0-9_-]{4,40}$/;
/** A make conversation's id. */
export const makeTalk = (job: string): string => `m.${job}`;

export class Makes {
  private s: Services;
  constructor(s: Services) { this.s = s; }

  private key(talk: string): string { return `make:${talk}`; }
  job(talk: string): Job | null {
    const raw = this.s.egg.db.meta(this.key(talk));
    return raw ? (JSON.parse(raw) as Job) : null;
  }

  /** Asks for something to be made, or says more about something being made (`job` given again). Its conversation. */
  ask(a: MakeAsk): string {
    const talk = makeTalk(a.job && JOB.test(a.job) ? a.job : newId("card").replace("card_", ""));
    let job = this.job(talk);
    if (!job || !this.s.egg.definition.hatchlings[job.hatchling]) {
      const hatchling = a.hatchling && this.s.egg.definition.hatchlings[a.hatchling] ? a.hatchling : "h_first";
      job = { hatchling, title: (a.title?.trim() || shortTitle(a.text)).slice(0, 40), ...(a.context ? { context: a.context } : {}) };
      this.s.egg.db.setMeta(this.key(talk), JSON.stringify(job));
      this.s.talks.make(talk, hatchling);
      // One topic, so the job keeps one memory across turns and the hatchling is told of it when each ends.
      if (!this.s.runs.topics.get(talk, talk)) this.s.runs.topics.create(talk, hatchling, talk, a.text, job.title);
    }
    this.go(talk, job, a.text, a.context, a.attachments ?? []);
    return talk;
  }

  /** The owner says more in a make conversation, from Egg. */
  say(talk: string, text: string, screen?: string, attachments: BubbleAttachment[] = [], goal = false): void {
    const job = this.job(talk);
    if (!job) throw new Error("There is no such conversation");
    this.go(talk, job, text, [job.context, screen].filter(Boolean).join("\n\n"), attachments, goal);
  }

  private go(talk: string, job: Job, text: string, context: string | undefined, attachments: BubbleAttachment[], goal = false): void {
    this.s.stage.bubble("user", text, { talk, attachments: attachments.length ? attachments : undefined });
    // More while it works goes into that work.
    const run = this.s.runs.runIn(talk);
    if (!goal && !attachments.length && run && this.s.runs.steer(run, text, context)) return;
    const isCreature = job.context?.includes("make-a-creature");
    const sculpt = isCreature && this.s.stage.dialogue(talk, 1, "hatchling").length > 0;
    const step = this.s.steps.queue({ hatchling: job.hatchling, request: text, origin: "chat", talk, topic: talk, title: job.title, make: true, extra: context ?? job.context, attachments, goal, ...(sculpt ? { effort: "high" as const } : {}) });
    void (run ? this.s.runs.ended(run).then(() => this.s.steps.dispatch(step)) : this.s.steps.dispatch(step)).catch((e: Error) => this.s.egg.stream.emit({ type: "notice", text: e.message.slice(0, 120) }));
  }
}
