// Writes the world page's icons as path data from Fluent UI System Icons, so the page draws them on a canvas and in
// its panel with no network. Run by hand when the list changes: node apps/cloud/scripts/world-icons.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const blocks = createRequire(join(here, "..", "..", "..", "packages", "blocks", "package.json"));
const icons = join(dirname(blocks.resolve("@fluentui/svg-icons/package.json")), "icons");

/** The page's name for an icon, and Fluent's. */
const NAMES: Record<string, string> = {
  // Reactions.
  heart: "heart", like: "thumb_like", laugh: "emoji_laugh", wow: "emoji_surprise", sad: "emoji_sad", angry: "emoji_angry", fire: "fire", party: "balloon",
  clap: "hand_multiple", love: "emoji_sparkle", eyes: "eye", cheer: "hand_wave",
  // What the people who are not real show.
  think: "thinking", dots: "more_horizontal", smile: "emoji", meh: "emoji_meh", unsure: "emoji_sad_slight", idea: "lightbulb",
  // What a share is.
  screen: "desktop", camera: "video", voice: "mic", game: "games", call: "call",
  // What a thing is.
  site: "globe", document: "document", together: "people",
  // The panel.
  chat: "chat", thread: "chat_multiple", share: "share_screen_start", live: "live", search: "search", person: "person", open: "open", close: "dismiss", grow: "arrow_maximize", shrink: "arrow_minimize",
  send: "send", add: "add", wand: "wand", cube: "cube", lock: "lock_closed", link: "link", stop: "stop", play: "play", home: "home", edit: "edit", bin: "delete", yes: "checkmark",
  sound: "speaker_2", muted: "mic_off", place: "location", door: "door_arrow_right", star: "star", back: "arrow_left", up: "arrow_up", copy: "copy", settings: "settings", undo: "arrow_undo", redo: "arrow_redo",
  move: "arrow_move", turn: "arrow_rotate_clockwise", size: "resize", paint: "color", light: "weather_sunny", flag: "flag", text: "text_t", layers: "layer", eye: "eye", download: "arrow_download", upload: "arrow_upload",
};

function paths(fluent: string): string[] {
  for (const grid of [20, 24]) {
    const file = join(icons, `${fluent}_${grid}_filled.svg`);
    if (!existsSync(file)) continue;
    if (grid !== 20) throw new Error(`${fluent} has no 20 grid art`);
    return [...readFileSync(file, "utf8").matchAll(/ d="([^"]+)"/g)].map((m) => m[1]!);
  }
  throw new Error(`No Fluent icon named ${fluent}`);
}

const out = Object.entries(NAMES).map(([name, fluent]) => `  ${JSON.stringify(name)}: ${JSON.stringify(paths(fluent))},`).join("\n");
writeFileSync(join(here, "..", "world", "icon-paths.ts"), `// Written by scripts/world-icons.ts from Fluent UI System Icons (MIT), filled, on the 20 grid. Do not edit by hand.\nexport const ICON_PATHS = {\n${out}\n} as const;\nexport type IconName = keyof typeof ICON_PATHS;\n`);
console.log(`${Object.keys(NAMES).length} icons`);
