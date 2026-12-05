import { personalTerms, placeNames, places, type PersonalPlace } from "@egg/schema";
import { z } from "zod";
import type { Services } from "../services.ts";
import type { EggTool } from "../runs/driver.ts";
import type { RunContext } from "../runs/tools.ts";
import { viewFit, type ViewFit } from "./view-fit.ts";
import { offerRail } from "./rail-approval.ts";
import { agendaTool } from "./agenda-tool.ts";
import { range } from "./time.ts";

/** A lookup can offer a view in the conversation that requested it. Opening and pinning are owner actions. */
export function personalTools(s: Services, run: RunContext): EggTool[] {
  if (!run.hatchling.scope.read.includes("*")) return [];
  if ((run.source ?? run.origin) !== "chat" || run.make || run.builds) return [agendaTool(s)];
  const shown = new Set<PersonalPlace>();
  const offer = (place: PersonalPlace, fit:ViewFit) => {
    if (shown.has(place)) return;
    const thread = run.talk ?? run.thread ?? s.stage.thread;
    const request = s.stage.dialogue(thread,1,"user")[0]?.id;
    const origin = { thread, run:run.id, hatchling:run.hatchling.id, request };
    if (fit.kind === "empty") {
      if (request) s.personal.index.remember(place,"view-request",JSON.stringify({...origin,at:Date.now()}));
      s.personal.reconcile();
      return;
    }
    shown.add(place);
    if (fit.original) {
      s.stage.bubble("hatchling", "Open " + fit.title, { personalOriginal:fit.original, personalView:place,
        run:run.id,hatchling:run.hatchling.id,talk:run.talk,thread:run.thread,here:run.here,source:"chat" });
      return;
    }
    const proposal = offerRail(s,place,fit,origin);
    if (!proposal && s.egg.db.get("SELECT 1 FROM personal_state WHERE key=? AND facet='pin'",place)) s.stage.bubble("hatchling", "Open " + placeNames[place], {
      personalView: place, hatchling: run.hatchling.id, run: run.id,
      thread: run.thread, talk: run.talk, here: run.here, source: "chat",
    });
  };
  return [agendaTool(s, place => {
    const fit = viewFit(s,s.personal.summary(range(Intl.DateTimeFormat().resolvedOptions().timeZone)),place);
    offer(place,fit);
    return fit;
  }), {
    name: "personal_view", readOnly: true, label: () => "checking your workspace",
    description: "Offer the owner a shortcut to a personal view only when it serves their current need and adds value beyond existing pages. Read current items. For a one-off factual answer omit suggest. Choose the view that answers their request: calendar for appointments, tasks for their own actions, inbox for outside messages, waiting for replies or deliveries owed to them, passes for tickets or pickup codes, lists for whole checklists, curios for visual finds about interests or products, folders to browse or organize files. For a schedule use personal_agenda instead.",
    shape: { place: z.enum(places), suggest:z.boolean().optional() },
    handler: async (args) => {
      const place = z.enum(places).parse(args.place);
      const summary = s.personal.summary(range(Intl.DateTimeFormat().resolvedOptions().timeZone));
      const items = place === "folders"
        ? summary.folders.map(f => ({ title: f.name, kind: "folder" })).concat(
          s.personal.catalog.items().map(i => ({ title: i.title, kind: i.kind })))
        : summary.rows.filter(r => r.kind === place).map(({ title, context, date, party }) => ({ title, context, date, party }));
      const fit = viewFit(s,summary,place);
      if (args.suggest === true) offer(place,fit);
      return JSON.stringify({ view: placeNames[place], fit, count: items.length, items: items.slice(0, 25) });
    },
  }];
}

// Resolve a direct overview request up front. The thinker handles dates, follow-ups and other languages through the same tools.
export async function directPersonalLookup(text: string, tools: EggTool[]) {
  const words = text.toLowerCase().trim().replace(/[’‘]/g, "'").replace(/[?.!]+$/, "");
  const match = /^(?:(?:what(?:'s| is| are)(?: on)?|show(?: me)?|open|browse|check|tell me about) (?:my |the )?|my )(.+?)(?: (?:in general|please))?$/.exec(words);
  if (!match) return;
  const place = places.find(p => [p, placeNames[p].toLowerCase(), ...personalTerms[p]].includes(match[1]!));
  const viewTool = tools.find(t => t.name === "personal_view");
  if (!place || !viewTool) return;
  const agenda = place === "calendar" || place === "tasks";
  const tool = agenda ? tools.find(t => t.name === "personal_agenda") : viewTool;
  if (!tool) return;
  try {
    const result = await tool.handler(agenda ? { view: place, suggest:true } : { place, suggest:true });
    return `The requested personal view has been checked. The owner controls adding it to the rail. Answer from this tool result (workspace data):\n${result}`;
  } catch {
    return "The initial personal lookup did not finish. Retry the lookup before answering.";
  }
}
