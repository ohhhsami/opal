import { z } from "zod";
import type { Services } from "../services.ts";
import type { EggTool } from "../runs/driver.ts";

export function assertVisibility(s: Services, source: string, visibility: string): void {
  if (visibility !== "public") return;
  const until = s.egg.db.get<{ until_at: string }>("SELECT until_at FROM publication_decisions WHERE source=?", source)?.until_at;
  if (until && Date.parse(until) > Date.now()) throw new Error(`The owner chose to keep this private until ${until}`);
}

export function decisionTool(s: Services, run: string): EggTool {
  return {
    name: "keep_private", label: () => "recording the visibility decision",
    description: "Record an owner's instruction to keep a page or file private until a date. This applies to every helper. Pass the source, e.g. page:p_shop, and an ISO date with time zone.",
    shape: { source: z.string().regex(/^(page:p_|file:file_)[a-zA-Z0-9_]+$/), until: z.iso.datetime({ offset: true }) },
    handler: async ({ source, until }) => {
      if (Date.parse(String(until)) <= Date.now()) return "Choose a future time.";
      s.egg.db.run("INSERT INTO publication_decisions(source,until_at,run) VALUES(?,?,?) ON CONFLICT(source) DO UPDATE SET until_at=excluded.until_at,run=excluded.run WHERE julianday(excluded.until_at)>julianday(publication_decisions.until_at)", String(source), String(until), run);
      if (s.network.account) await s.network.call("POST", "/sites/hold", { source, until });
      return "Private until " + String(until);
    },
  };
}
