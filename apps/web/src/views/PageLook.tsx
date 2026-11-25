// A page's icon, set by hand. Opened by pressing the icon beside the page's title. The rail shows the same icon.
import { ICONS, Icon, useEgg } from "@egg/blocks";
import { serialise } from "@egg/schema";
import { Sheet } from "./overlays.tsx";

export function PageLook({ id }: { id: string }) {
  const rt = useEgg();
  const page = rt.definition.pages[id];
  if (!page) return null;
  const set = (icon: string) => void rt.edit([{ path: `pages/${page.id}.json`, content: serialise({ ...page, icon }) }], "Change a page's icon").catch((e: Error) => rt.toast(e.message));
  return (
    <Sheet title={page.title}>
      <div className="look-icons" role="group" aria-label="Icon">
        {ICONS.map((n) => (
          <button type="button" key={n} className="look-icon" aria-label={n} title={n} aria-pressed={(page.icon ?? "file-text") === n} onClick={() => set(n)}><Icon name={n} size={22} /></button>
        ))}
      </div>
    </Sheet>
  );
}
