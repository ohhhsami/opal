// The hatchling's way to put something online. Only what the owner asked to share: an address is public to whoever has it.
import { z } from "zod";
import type { EggTool } from "../runs/driver.ts";
import type { RunContext } from "../runs/tools.ts";
import type { Services } from "../services.ts";
import { mine, publish, versionOf } from "./publish.ts";
import { candidates } from "./sources.ts";

export function publishTool(s: Services, run: RunContext): EggTool {
  // A site the run just wrote is still in its own tree.
  const roots = [...new Set([run.tree, run.cwd, s.egg.store.dir].filter((d): d is string => !!d))];
  return {
    name: "publish", label: () => "putting it online",
    description: "Puts a website page or a file online at an address, on the owner's account. Only when the owner asked to share or publish it. page: the id of a page that is one Embed (a website in sites/<page id>/, or inline html). file: the id of an HTML, Markdown or text file kept in the egg. public: true lists it for everyone to find; false (the default) gives an address that only those who have it can open. Whether people use it together, and whether it asks visitors to sign in, come from egg.site.json beside the site's files: load the design-a-website skill. Publishing again, from the same page or file or with the same title as something already online (a new version of it), updates that one address: never publish a second copy. Returns the address.",
    shape: { page: z.string().max(80).optional(), file: z.string().max(80).optional(), public: z.boolean().optional(), title: z.string().max(120).optional(), about: z.string().max(300).optional() },
    handler: async (a) => {
      if (!s.network.account) return "Not published. The owner is not signed in: they sign in from Share, in the top bar at home.";
      const source = typeof a.page === "string" ? `page:${a.page}` : typeof a.file === "string" ? `file:${a.file}` : null;
      if (!source) return "Not published. Give a page or a file.";
      if (!candidates(s.egg, roots).some((c) => c.source === source)) return "Not published. A page must be one Embed with its files in sites/<page id>/ (index.html), and a file must be HTML, Markdown or text.";
      try {
        const title = (a.title as string | undefined) ?? candidates(s.egg, roots).find((c) => c.source === source)!.title;
        const replaces = versionOf(await mine(s), source, title);
        const visibility = a.public === true ? "public" : a.public === false ? "private" : undefined;
        const site = await publish(s, source, { visibility, title: a.title as string | undefined, about: a.about as string | undefined, replaces }, roots);
        return `${replaces ? "Updated" : "Published"} ${site.visibility === "public" ? "for everyone" : "privately"} at ${site.url}${site.together ? ". People who open it are in it together." : ""}`;
      } catch (e) {
        return `Not published. ${(e as Error).message}`;
      }
    },
  };
}
