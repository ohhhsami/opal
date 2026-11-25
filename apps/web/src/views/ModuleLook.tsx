// A module's look, set by hand: the colour of its tile and the icon it carries. Opened with a right click on the
// tile in the room or on the module's name beside the page. Hatchlings name the icon; the user has the last word.
import { useEgg } from "@egg/blocks";
import { MODULE_COLOURS, type ModuleColour, serialise } from "@egg/schema";
import { TILE_COLOURS, TileIcon, tileColour, tileIcons } from "@egg/shell";
import { useEffect, useState } from "react";
import { Sheet } from "./overlays.tsx";

export function ModuleLook({ id }: { id: string }) {
  const rt = useEgg();
  const egg = rt.definition.egg;
  const index = egg.modules.findIndex((m) => m.id === id);
  const mod = egg.modules[index];
  const [icons, setIcons] = useState<string[]>([]);
  useEffect(() => void tileIcons().then(setIcons), []);
  if (!mod) return null;
  const shown = tileColour(mod.color, index);
  const set = (patch: { color?: ModuleColour; icon?: string }, said: string) =>
    void rt.edit([{ path: "egg.json", content: serialise({ ...egg, modules: egg.modules.map((m) => (m.id === id ? { ...m, ...patch } : m)) }) }], said);
  return (
    <Sheet title={mod.name}>
      <div className="look-colours" role="group" aria-label="Colour">
        {MODULE_COLOURS.map((c) => (
          <button type="button" key={c} className="look-colour" style={{ "--swatch": TILE_COLOURS[c] } as React.CSSProperties} aria-label={c} aria-pressed={TILE_COLOURS[c] === shown} onClick={() => set({ color: c }, "Recolour a module")} />
        ))}
      </div>
      <div className="look-icons" role="group" aria-label="Icon" style={{ "--swatch": shown } as React.CSSProperties}>
        {icons.map((n) => (
          <button type="button" key={n} className="look-icon" aria-label={n} title={n} aria-pressed={(mod.icon ?? "box") === n} onClick={() => set({ icon: n }, "Change a module's icon")}>
            <TileIcon name={n} />
          </button>
        ))}
      </div>
    </Sheet>
  );
}
