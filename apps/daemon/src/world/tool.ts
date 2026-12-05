// The hatchling's way to build a world of the owner's own (plan/36-own-worlds.md). A scene is one document on the
// network: read whole, changed, written whole. The network clamps what it keeps and says what was wrong with it.
// Nothing here calls a model: what a model makes for a world, the hatchling makes through this.
import { OWN_KINDS, OWN_LIMITS, OWN_SIZES, type OwnScene, type OwnSeen, type OwnWorld, type SceneProblem } from "@egg/schema/own-world";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";
import { madePath } from "../make/keep.ts";
import { prepareScratch } from "../make/scratch.ts";
import { NetworkError } from "../publish/network.ts";
import type { EggTool } from "../runs/driver.ts";
import type { RunContext } from "../runs/tools.ts";
import type { Services } from "../services.ts";
import { Pictures } from "./pictures.ts";

const ACTIONS = ["list", "make", "read", "write", "set", "remove_scene"] as const;
type Action = (typeof ACTIONS)[number];
const LABELS: Record<Action, string> = { list: "looking at your worlds", make: "making a world", read: "looking at a world", write: "building a world", set: "changing a world", remove_scene: "removing a scene" };
const LISTS = ["blocks", "shapes", "screens", "texts", "spawns", "zones", "effects", "rules"] as const;
const WORLD = /^[a-z2-7]{16}$/;
const SCENE = /^[A-Za-z0-9:_~-]{1,64}$/;
/** A scene longer than this is read from its file, not from the answer. */
const SHOWN = 30_000;
const NOT_SIGNED = "Not done. The owner is not signed in: they sign in from Share, in the top bar at home.";

export const WORLD_TOOL_SAYS = "Builds worlds of the owner's own: 3D spaces at an address, where people walk about, talk and play together. Make or change a world only when the owner asked. Load the build-a-world skill first: it has the scene format. action: list (the owner's worlds, sizes and scenes). make {name, kind: room|field|board, size: small|medium|large, about?}. read {world, scene?}: a scene as JSON, its version and the world's size; the start scene when none is named. write {world, scene?, name?, document}: the whole scene, or file: a JSON file in your folder; a new scene id makes a scene. It returns the address, what was kept and every problem: fix them and write again. Read a scene before you write it. set {world, name?, about?, public?, start?}. remove_scene {world, scene}. In a screen's page, picture:<id> shows a picture the picture tool kept.";

/** A scene as text, one thing to a line, so one line is one edit. */
const lines = (scene: object): string => `{\n${Object.entries(scene).map(([k, v]) => `${JSON.stringify(k)}: ${Array.isArray(v) && v.length ? `[\n${v.map((x) => JSON.stringify(x)).join(",\n")}\n]` : JSON.stringify(v)}`).join(",\n")}\n}`;
/** Where a world's edges are. Its sizes are units; its middle is x 0, z 0, and the floor's top is y 0. */
export const edgesOf = (w: Pick<OwnWorld, "width" | "length" | "height">): string => `x ${-w.width / 2} to ${w.width / 2}, z ${-w.length / 2} to ${w.length / 2}, y 0 to ${w.height}`;
const said = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const count = (scene: unknown, list: string): number => { const v = (scene as Record<string, unknown> | null)?.[list]; return Array.isArray(v) ? v.length : 0; };

export function worldTool(s: Services, run: RunContext): EggTool {
  /** Each scene's version as this run last read or wrote it. */
  const seen = new Map<string, number>();
  const pictures = new Pictures(s.egg);
  const call = <T,>(method: string, path: string, body?: unknown): Promise<T> => s.network.call<T>(method, path, body);
  const address = (id: string): string => `${s.network.url}/w/${id}`;
  const line = (w: OwnWorld): string => `${w.id} "${w.name}": a ${w.size} ${w.kind}, ${w.width} by ${w.length} by ${w.height} units, ${w.visibility}, at ${address(w.id)}. Scenes: ${w.scenes.map((x) => `${x.id} "${x.name}"${x.id === w.start ? " (start)" : ""}`).join(", ")}`;
  /** The scene as a file in the run's folder, where git and the check never look. Its path from that folder. */
  const keep = (world: string, scene: string, text: string): string | null => {
    if (!run.cwd) return null;
    const dir = join(prepareScratch(run.cwd), "worlds");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${world}.${scene.replace(/[^A-Za-z0-9_-]/g, "-")}.json`);
    writeFileSync(path, text);
    return relative(run.cwd, path);
  };

  const acts: Record<Action, (a: Record<string, unknown>, id: string, scene: string) => Promise<string>> = {
    list: async () => {
      const { worlds } = await call<{ worlds: OwnWorld[] }>("GET", "/worlds/mine");
      return worlds.length ? worlds.map(line).join("\n") : "No worlds yet.";
    },
    make: async (a) => {
      const name = said(a.name).slice(0, OWN_LIMITS.name);
      if (!name) return "Not done. Give a name.";
      // A second world of the same name is never made quietly: a retry after an error would leave two.
      const same = (await call<{ worlds: OwnWorld[] }>("GET", "/worlds/mine")).worlds.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());
      if (same) return `Not done. The owner already has a world named "${same.name}" (${same.id}): build in it, or give another name.`;
      const about = said(a.about).slice(0, OWN_LIMITS.about);
      const { world } = await call<{ world: OwnWorld }>("POST", "/worlds", { name, ...(about ? { about } : {}), kind: a.kind ?? "room", size: a.size ?? "small" });
      return `Made ${line(world)}\nRead its start scene, then write it.`;
    },
    read: async (_a, id, named) => {
      const { world } = await call<OwnSeen>("GET", `/worlds/${id}`);
      const scene = named || world.start;
      const got = await call<{ scene: OwnScene; version: number }>("GET", `/worlds/${id}/scenes/${scene}`);
      seen.set(`${id}/${scene}`, got.version);
      pictures.fold(got.scene);
      const text = lines(got.scene);
      const file = keep(id, scene, text);
      const others = world.scenes.filter((x) => x.id !== scene).map((x) => x.id);
      const head = `"${world.name}", a ${world.kind} of ${world.width} by ${world.length} by ${world.height} units: ${edgesOf(world)}. Scene ${scene}, version ${got.version}${scene === world.start ? ", where a visit starts" : ""}.${others.length ? ` Other scenes: ${others.join(", ")}.` : ""}`;
      if (file && text.length > SHOWN) return `${head}\nToo long to show (${text.length} characters). It is in ${file}: change that file, then write with file.`;
      return `${head}${file ? `\nAlso in ${file}: change that and write with file, or write with document.` : ""}\n${text}`;
    },
    write: async (a, id, named) => {
      const { world } = await call<OwnSeen>("GET", `/worlds/${id}`);
      const scene = named || world.start;
      const key = `${id}/${scene}`;
      let doc: unknown = a.document;
      if (said(a.file)) {
        const path = run.cwd ? madePath(said(a.file), run.cwd) : null;
        if (!path) return "Not done. The file must be in your working folder.";
        try { doc = JSON.parse(readFileSync(path, "utf8")); } catch (e) { return `Not done. ${said(a.file)} is not JSON: ${(e as Error).message}`; }
      }
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) return "Not done. Give the whole scene as document, or the file it is in.";
      const base = seen.get(key);
      // What the owner built by hand is never written over unread.
      if (base === undefined && world.scenes.some((x) => x.id === scene)) return "Not done. Read this scene first: it may hold what the owner built.";
      const sent = LISTS.map((list) => count(doc, list));
      const mine = await pictures.unfold(doc);
      const name = said(a.name).slice(0, OWN_LIMITS.label);
      const out = await call<{ scene: OwnScene; version: number; problems?: SceneProblem[]; refused?: boolean }>("PUT", `/worlds/${id}/scenes/${scene}`, { scene: doc, ...(name ? { name } : {}), ...(base === undefined ? {} : { base }) });
      const problems = [...mine, ...(out.problems ?? [])];
      const fix = problems.length ? `\n${problems.length} to fix, then write again:\n${problems.map((p) => `- ${p.where}: ${p.message}`).join("\n")}` : "";
      if (out.refused) return `Not done. The scene was not kept.${fix}`;
      seen.set(key, out.version);
      pictures.fold(out.scene);
      const file = keep(id, scene, lines(out.scene));
      const kept = LISTS.map((list, i) => ({ list, n: count(out.scene, list), of: sent[i]! })).filter((x) => x.n || x.of).map((x) => `${x.n}${x.of > x.n ? ` of ${x.of}` : ""} ${x.list}`).join(", ");
      return `Written: scene ${scene} of "${world.name}", version ${out.version}, at ${address(id)}. Kept: ${kept || "nothing"}.${file ? ` As kept, it is in ${file}.` : ""}${fix}`;
    },
    set: async (a, id) => {
      const name = said(a.name).slice(0, OWN_LIMITS.name);
      const patch = {
        ...(name ? { name } : {}), ...(typeof a.about === "string" ? { about: said(a.about).slice(0, OWN_LIMITS.about) } : {}),
        ...(typeof a.public === "boolean" ? { visibility: a.public ? "public" : "private" } : {}), ...(said(a.start) ? { start: said(a.start) } : {}),
      };
      if (!Object.keys(patch).length) return "Not done. Give name, about, public or start.";
      const { world } = await call<{ world: OwnWorld }>("PATCH", `/worlds/${id}`, patch);
      return `Changed: ${line(world)}`;
    },
    remove_scene: async (_a, id, scene) => {
      if (!scene) return "Not done. Give the scene.";
      await call("DELETE", `/worlds/${id}/scenes/${scene}`);
      seen.delete(`${id}/${scene}`);
      return `Removed scene ${scene}.`;
    },
  };

  return {
    name: "world", label: (a) => {
      const scene = said(a.name) || said(a.scene);
      if (scene && (a.action === "read" || a.action === "write")) {
        return `${a.action === "read" ? "Reading" : "Saving"} scene · ${scene.slice(0, OWN_LIMITS.label)}`;
      }
      return LABELS[a.action as Action] ?? "building a world";
    },
    description: WORLD_TOOL_SAYS,
    shape: {
      action: z.enum(ACTIONS), world: z.string().optional(), scene: z.string().optional(), name: z.string().optional(), about: z.string().optional(),
      kind: z.enum(OWN_KINDS).optional(), size: z.enum(OWN_SIZES).optional(), document: z.record(z.string(), z.unknown()).optional(), file: z.string().max(1000).optional(),
      public: z.boolean().optional(), start: z.string().optional(),
    },
    handler: async (a) => {
      const action = a.action as Action;
      if (!acts[action]) return `Not done. action is one of ${ACTIONS.join(", ")}.`;
      if (!s.network.url) return "Not done. No cloud is set up: the owner sets one up in Settings.";
      if (!s.network.account) return NOT_SIGNED;
      const id = said(a.world), scene = said(a.scene);
      if (action !== "list" && action !== "make" && !WORLD.test(id)) return "Not done. Give the world's id: list shows them.";
      if (scene && !SCENE.test(scene)) return "Not done. A scene's id is lower-case letters, digits, - and _.";
      try {
        return await acts[action](a, id, scene);
      } catch (e) {
        if (e instanceof NetworkError && e.status === 401) return NOT_SIGNED;
        if (e instanceof NetworkError && e.status === 409 && action === "write") return "Not done. It changed since you read it: read it again.";
        return `Not done. ${(e as Error).message}`;
      }
    },
  };
}
