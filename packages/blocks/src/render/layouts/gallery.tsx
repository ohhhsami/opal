// The gallery layout: the card grid with a large cover, taken from an image field.
import { fieldOf } from "@egg/schema";
import type { LayoutProps } from "../../core/runtime.ts";
import { CardGrid } from "./cards.tsx";
import { titleField } from "./shared.tsx";

export function Gallery({ view, collection, rows, fields, height, address }: LayoutProps) {
  const chosen = view.layouts.gallery?.cover ?? view.layouts.cards?.cover;
  // Unset means the first image field. Null means the user chose no cover.
  const cover = chosen === null ? undefined : (chosen ? fieldOf(collection, chosen) : undefined) ?? collection.fields.find((f) => f.type === "image" && !f.hidden);
  return <CardGrid collection={collection} rows={rows} fields={fields} height={height} address={address} title={titleField(collection)} cover={cover?.type === "image" ? cover : undefined} large max={2} />;
}
