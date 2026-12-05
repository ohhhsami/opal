// Read the same private Library the owner's helper sheet opens.
import { helperFiles, helperLibrary } from "./artifacts.ts";
import { readArtifact } from "./saved-work.ts";
import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { fileText } from "../data/search-files.ts";
import { SCRATCH } from "../make/scratch.ts";
import type { Services } from "../services.ts";
import type { EggTool } from "./driver.ts";

export function libraryTool(s: Services, helper: string, cwd: string): EggTool {
  return {
    name: "library", readOnly: true, label: () => "reading your Library",
    description: "List your private cloud Library. Pass the exact key to open an original file. Local deliveries are also available through other_work.",
    shape: { key: z.string().min(1).max(512).optional() },
    handler: async ({ key }) => {
      if (key === undefined) {
        const { files } = await helperLibrary(s, helper);
        return JSON.stringify(files);
      }
      if (typeof key !== "string" || /[\\\0]/.test(key) || key.split("/").some(part => !part || part === "." || part === "..")) return "Invalid Library key.";
      const local = helperFiles(s, helper).find(f => f.id === key || f.cloud_key === key);
      if (local) return readArtifact(s, s.egg.definition.hatchlings[helper]!, local.id);
      const response = await s.cloud.libraryFile(helper, key);
      const scratch = join(cwd, SCRATCH);
      await mkdir(scratch, { recursive: true });
      const folder = await mkdtemp(join(scratch, "library-"));
      const disposition = response.headers.get("content-disposition")?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const label = disposition ? basename(decodeURIComponent(disposition)) : basename(key);
      const name = label && label !== "." && label !== ".." ? label : "artifact";
      const path = join(folder, name);
      try {
        const out = createWriteStream(path, { flags: "wx", mode: 0o600 });
        await pipeline(response.body ?? [], out);
      } catch (error) {
        await rm(folder, { force: true, recursive: true });
        throw error;
      }
      const text = await fileText(path, name, response.headers.get("content-type")).catch(() => "");
      return [key, "File in your working folder: " + path, text].filter(Boolean).join("\n");
    },
  };
}
