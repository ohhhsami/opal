// The hatchling's way to put something online. Only what the owner asked to share: an address is public to whoever has it.
import { gameTitle } from "../game-builds.ts";
import { formatErrors } from "@egg/checker";
import { levelOf } from "@egg/schema";
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";
import type { RunContext } from "../runs/tools.ts";
import type { Services } from "../services.ts";
import { mine, publish, versionOf } from "./publish.ts";
import { gather } from "./sources.ts";

export function publishTool(s: Services, run: RunContext): EggTool {
  // A site the run just wrote is still in its own tree.
  const roots = [...new Set([run.tree, run.cwd, s.egg.store.dir].filter((d): d is string => !!d))];
  return {
    name: "publish", label: () => "putting it online",
    description: "Puts a website page or a file online at an address, on the owner's account. Only when the owner asked to share or publish it. page: the id of a page that is one Embed (a website in sites/<page id>/, or inline html). file: the id of an HTML, Markdown or text file kept in the workspace. public: true lists it for everyone to find; false (the default) gives an address that only those who have it can open. Whether people use it together, and whether it asks visitors to sign in, come from opal.site.json beside the site's files: load the design-a-website skill. One thing has one address. Publishing again, from the same page or file or with the same title, updates that address. A website kept as a page is published from its page, never from an HTML file copy of it. Never publish to preview or test: an address is for people. When the owner already has things online, say which this is: replaces: the id of the one it is a new version of (it keeps that address), or new: true only for a different thing the owner asked to share. Returns the address.",
    shape: { page: z.string().max(80).optional(), file: z.string().max(80).optional(), public: z.boolean().optional(), title: z.string().max(120).optional(), about: z.string().max(300).optional(), replaces: z.string().max(40).optional(), new: z.boolean().optional() },
    handler: async (a) => {
      if (levelOf(run.hatchling, "publish") === "never") return "Not published. Your access says never for publishing.";
      if (!s.network.account) return "Not published. The owner is not signed in: they sign in from Share, in the top bar at home.";
      const source = typeof a.page === "string" ? `page:${a.page}` : typeof a.file === "string" ? `file:${a.file}` : null;
      if (!source) return "Not published. Give a page or a file.";
      try {
        if (run.tree && source.startsWith("page:")) {
          const errors = await s.egg.gate.check(run.id, run.hatchling);
          if (errors.length) return "Not published. " + formatErrors(errors);
        }
        const draft = gather(s.egg, source, roots, run.tree);
        const title = (a.title as string | undefined) ?? draft.title;
        const online = await mine(s);
        const named = typeof a.replaces === "string" ? online.find((x) => x.id === a.replaces) : undefined;
        if (typeof a.replaces === "string" && !named) return `Not published. Nothing of the owner's online has the id ${a.replaces}.`;
        const replaces = named ?? versionOf(online, source, title);
        // A second address is never made quietly: one website published from a draft file, then its page, was online three times.
        if (!replaces && online.length && a.new !== true) {
          const list = online.slice(0, 12).map((x) => `${x.id} "${x.title}" (${x.source})`).join("; ");
          return `Not published. Already online: ${list}${online.length > 12 ? `, and ${online.length - 12} more` : ""}. If this is a new version of one of them, publish again with replaces: its id. Only if it is a different thing the owner asked to share, publish again with new: true.`;
        }
        const visibility = a.public === true ? "public" : a.public === false ? "private" : undefined;
        const site = await publish(s, source, { visibility, title: a.title as string | undefined, about: a.about as string | undefined, replaces }, draft, step => s.runs.gameStep(run.id, step));
        // The owner is shown where it went: the address and its code, in the thing's sharing.
        s.egg.db.setMeta("published:" + run.id, site.url + "?revision=" + site.revision);
        const gameTalk = run.talk && gameTitle(s, run.talk) ? run.talk : undefined;
        s.egg.stream.emit({ type: "published", source, title: site.title, ...(gameTalk ? { gameTalk } : {}) });
        return `${replaces ? "Updated" : "Published"} ${site.visibility === "public" ? "for everyone" : "privately"} at ${site.url}${site.together ? ". People who open it are in it together." : ""}`;
      } catch (e) {
        return `Not published. ${(e as Error).message}`;
      }
    },
  };
}
