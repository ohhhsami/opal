// A module tile's look: its colour and its icon. Colours are vibrant, never grey, and turn in an order that keeps
// neighbours apart. The names match the egg file's; the shell owns how they look.
export const TILE_COLOURS = {
  blue: "#4d6bfa",
  orange: "#ff7a2f",
  green: "#21c26b",
  pink: "#f2489b",
  violet: "#8c5cf5",
  amber: "#f7b52c",
  teal: "#14b8b0",
  red: "#f0464f",
} as const;
export type TileColour = keyof typeof TILE_COLOURS;
const ORDER = Object.keys(TILE_COLOURS) as TileColour[];

/** The colour a module's tile shows: its own, or the next in turn by its place among the modules. */
export function tileColour(chosen: string | undefined, index: number): string {
  return TILE_COLOURS[chosen as TileColour] ?? TILE_COLOURS[ORDER[index % ORDER.length]!];
}

/** Every icon a tile can carry, by name. */
export const tileIcons = (): Promise<string[]> => import("./iconShapes.ts").then((m) => Object.keys(m.ICON_SHAPES));
