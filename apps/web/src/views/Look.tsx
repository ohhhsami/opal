// A look set by hand: a module's colour and icon, a page's icon. One set of icons and one grid for both, opened by
// pressing the icon itself. Hatchlings name the icon; the owner has the last word.
import { ICONS, Icon, useEgg } from "@egg/blocks";
import { type Definition, MODULE_COLOURS, type ModuleColour, moduleHome, type Page, pageModule, serialise } from "@egg/schema";
import { TILE_COLOURS, tileColour } from "@egg/shell";
import type { CSSProperties } from "react";
import { Sheet } from "./overlays.tsx";

/** The icon a page shows. A module's overview has none of its own: it is the module, so it shows the module's icon in the module's colour. */
export function lookOf(definition: Definition, page: Page): { icon: string; module?: string; colour?: string } {
  const id = page.kind === "home" ? pageModule(definition, page) : undefined;
  const index = definition.egg.modules.findIndex((m) => m.id === id);
  const mod = definition.egg.modules[index];
  if (!mod || moduleHome(definition, mod.id)?.id !== page.id) return { icon: page.icon ?? "file-text" };
  return { icon: mod.icon ?? "box", module: mod.id, colour: tileColour(mod.color, index) };
}

function Icons({ value, swatch, pick }: { value: string; swatch?: string; pick: (icon: string) => void }) {
  return (
    <div className="look-icons" role="group" aria-label="Icon" style={swatch ? ({ "--swatch": swatch } as CSSProperties) : undefined}>
      {ICONS.filter((n) => n !== "egg" && n !== "bird").map((n) => (
        <button type="button" key={n} className="look-icon" aria-label={n} title={n} aria-pressed={value === n} onClick={() => pick(n)}><Icon name={n} size={22} filled={value === n} /></button>
      ))}
    </div>
  );
}

export function ModuleLook({ id }: { id: string }) {
  const rt = useEgg();
  const egg = rt.definition.egg;
  const index = egg.modules.findIndex((m) => m.id === id);
  const mod = egg.modules[index];
  if (!mod) return null;
  const shown = tileColour(mod.color, index);
  const set = (patch: { color?: ModuleColour; icon?: string }, said: string) =>
    void rt.edit([{ path: "egg.json", content: serialise({ ...egg, modules: egg.modules.map((m) => (m.id === id ? { ...m, ...patch } : m)) }) }], said).catch((e: Error) => rt.toast(e.message));
  return (
    <Sheet title={mod.name}>
      <div className="look-colours" role="group" aria-label="Colour">
        {MODULE_COLOURS.map((c) => (
          <button type="button" key={c} className="look-colour" style={{ "--swatch": TILE_COLOURS[c] } as CSSProperties} aria-label={c} aria-pressed={TILE_COLOURS[c] === shown} onClick={() => set({ color: c }, "Recolour a module")} />
        ))}
      </div>
      <Icons value={mod.icon ?? "box"} swatch={shown} pick={(icon) => set({ icon }, "Change a module's icon")} />
    </Sheet>
  );
}

export function PageLook({ id }: { id: string }) {
  const rt = useEgg();
  const page = rt.definition.pages[id];
  if (!page) return null;
  return (
    <Sheet title={page.title}>
      <Icons value={page.icon ?? "file-text"} pick={(icon) => void rt.edit([{ path: `pages/${page.id}.json`, content: serialise({ ...page, icon }) }], "Change a page's icon").catch((e: Error) => rt.toast(e.message))} />
    </Sheet>
  );
}
