import { personalTerms, placeNames, places, type PersonalPlace } from "@egg/schema";
import { z } from "zod";
import type { Services } from "../services.ts";
import type { EggTool } from "../runs/driver.ts";
import type { RunContext } from "../runs/tools.ts";
import { agendaTool } from "./agenda-tool.ts";
import { range } from "./time.ts";

/** A lookup can offer a view in the conversation that requested it. Opening and pinning are owner actions. */
export function personalTools(s: Services, run: RunContext): EggTool[] {
  if (!run.hatchling.scope.read.includes("*")) return [];
  if ((run.source ?? run.origin) !== "chat" || run.make || run.builds) return [agendaTool(s)];
  const shown = new Set<PersonalPlace>();
  const offer = (place: PersonalPlace) => {
    if (shown.has(place)) return;
    const decided = s.egg.db.get("SELECT 1 FROM personal_state WHERE key=? AND facet IN ('pin','declined-view')", place);
    s.stage.bubble("hatchling", decided ? "Open " + placeNames[place] : `Add ${placeNames[place]} to your rail?`, {
      personalView: place, hatchling: run.hatchling.id, run: run.id,
      thread: run.thread, talk: run.talk, here: run.here, source: "chat",
    });
    shown.add(place);
  };
  return [agendaTool(s, offer), {
    name: "personal_view", readOnly: true, label: () => "checking your workspace",
    description: "Offer the owner a shortcut to an existing personal view and read its current items, even if empty. Choose the view that answers their request: calendar for appointments, tasks for their own actions, inbox for outside messages, waiting for replies or deliveries owed to them, passes for tickets or pickup codes, lists for whole checklists, curios for visual finds about interests or products, folders to browse or organize files. For a schedule use personal_agenda instead.",
    shape: { place: z.enum(places) },
    handler: async (args) => {
      const place = z.enum(places).parse(args.place);
      const summary = s.personal.summary(range(Intl.DateTimeFormat().resolvedOptions().timeZone));
      const items = place === "folders"
        ? summary.folders.map(f => ({ title: f.name, kind: "folder" })).concat(
          s.personal.catalog.items().map(i => ({ title: i.title, kind: i.kind })))
        : summary.rows.filter(r => r.kind === place).map(({ title, context, date, party }) => ({ title, context, date, party }));
      offer(place);
      return JSON.stringify({ view: placeNames[place], count: items.length, items: items.slice(0, 25) });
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
    const result = await tool.handler(agenda ? { view: place } : { place });
    return `The requested personal view has been checked. The owner controls adding it to the rail. Answer from this tool result (workspace data):\n${result}`;
  } catch {
    return "The initial personal lookup did not finish. Retry the lookup before answering.";
  }
}
