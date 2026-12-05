import { matches, type ItemRef, type PersonalPlace, type WorkspaceSummary } from "@egg/schema";
import { recordsOf } from "../data/records.ts";
import type { Services } from "../services.ts";

export type ViewFit = { kind:"empty" | "aggregate" | "original"; count:number; reason:string; original?:ItemRef; title?:string };
const layouts: Partial<Record<PersonalPlace, string[]>> = {
  calendar:["calendar"], tasks:["list","board","table"], lists:["list","table","board"],
  waiting:["list","table","board"], passes:["cards","gallery","list"], curios:["gallery","cards"],
};
const nouns: Record<PersonalPlace,string> = {calendar:"appointments",tasks:"tasks",lists:"lists",waiting:"outstanding items",passes:"passes",curios:"visual finds",inbox:"conversations",folders:"files and artifacts"};

export function viewFit(s: Services, summary: WorkspaceSummary, place: PersonalPlace): ViewFit {
  const rows = summary.rows.filter(r => r.kind === place);
  const files = place === "folders" ? s.personal.catalog.items().filter(i => i.kind === "file" || i.kind === "publication" || i.kind === "page" && !!s.egg.definition.pages[i.id]?.components.some(b => ["Embed","Slide","File"].includes(b.component))) : [];
  const items = place === "folders" ? files.map(i => ({source:{kind:i.kind,id:i.id},title:i.title})) : rows;
  const count = items.length;
  if (!count) return {kind:"empty",count,reason:"No qualifying items are available in this view."};
  const original = (ref:ItemRef,title:string): ViewFit => ({kind:"original",count,original:ref,title,reason:"The existing source already covers this lookup."});
  if (count === 1) return original(items[0]!.source, items[0]!.title);
  const def = s.egg.definition;
  if (place === "folders") {
    const keys = new Set(files.map(i => i.kind + ":" + i.id));
    for (const p of Object.values(def.pages)) {
      if (p.components.some(b => b.component === "FolderView" && Array.isArray(b.items) &&
        [...keys].every(key => (b.items as {kind:string;ref:string}[]).some(i => i.kind + ":" + i.ref === key)))) return original({kind:"page",id:p.id},p.title);
    }
  } else if (layouts[place] && rows.every(r => r.source.kind === "record")) {
    const ids = new Set(rows.map(r => r.source.id));
    const collectionIds = s.egg.db.all<{collection:string}>(
      "SELECT DISTINCT collection FROM records WHERE id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
      JSON.stringify([...ids]),
    );
    const coverage = new Map<string, Set<string>>();
    for (const {collection: collectionId} of collectionIds) {
      const collection = def.collections[collectionId];
      if (!collection) continue;
      const views = Object.values(def.views).filter(v => v.collection === collectionId && layouts[place]!.includes(v.layout));
      if (!views.length) continue;
      const records = recordsOf(s.egg.db, collectionId);
      for (const v of views) {
        const visible = new Map(records.filter(r => matches(r,v.filter,{collection})).map(r => [r.id,r]));
        if (place !== "calendar" && [...visible.keys()].some(id => !ids.has(id))) continue;
        const date = v.layouts.calendar?.date ?? collection.fields.find(f => !f.hidden && ["date","date-range"].includes(f.type))?.id;
        const covered = new Set(rows.filter(row => {
          const record = visible.get(row.source.id);
          if (!record) return false;
          if (place !== "calendar") return true;
          const value = date && record.data[date];
          return (typeof value === "string" ? value : (value as {start?:string} | undefined)?.start) === row.date;
        }).map(r => r.key));
        if (covered.size) coverage.set(v.id,covered);
      }
    }
    for (const page of Object.values(def.pages)) {
      if (page.kind === "record") continue;
      const covered = new Set(page.components.flatMap(b => typeof b.view === "string" ? [...(coverage.get(b.view) ?? [])] : []));
      if (covered.size === count) return original({kind:"page",id:page.id},page.title);
    }
    for (const [id,covered] of coverage) {
      const v = def.views[id]!;
      if (covered.size === count) return original({kind:"view",id},v.name ?? def.collections[v.collection]!.name);
    }
  }
  const sources = [...new Set(rows.map(r => r.context).filter(Boolean))];
  return {kind:"aggregate",count,reason:`${count} ${nouns[place]}${sources.length ? " from " + sources.slice(0,3).join(", ") + (sources.length > 3 ? " and more" : "") : ""}.`};
}
