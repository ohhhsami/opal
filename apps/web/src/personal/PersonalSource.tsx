import { ViewBody, useEgg } from "@egg/blocks";
import { go, useStore } from "../state.ts";
import { Sheet } from "../views/overlays.tsx";
import { Thread, useReadingPane } from "./Thread.tsx";
import { backOriginal } from "./store.ts";
export function PersonalSource() {
  const rt = useEgg(),
    src = useStore((s) => s.nav.personalSource);
  const wide = useReadingPane();
  const inbox = useStore((s) => s.nav.personal === "inbox");
  if (!src || (wide && inbox && src.kind === "thread")) return null;
  if (src.kind === "thread") return <Thread key={src.id} id={src.id} />;
  const v = rt.definition.views[src.id],
    c = v && rt.definition.collections[v.collection];
  return v && c ? (
    <Sheet
      title={v.name ?? c.name}
      wide
      onClose={() => {
        if (!backOriginal()) go({ personalSource: undefined });
      }}
    >
      <ViewBody view={v} collection={c} address={"view:" + v.id} rows="fill" />
    </Sheet>
  ) : null;
}
