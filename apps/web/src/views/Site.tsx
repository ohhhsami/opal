// A page that is one Embed is a site: it fills the space between the rails, with no title, flat over the room.
// A page that is one File is shown the same way: the document, sheet, deck or video is the whole page.
// Flat, because HTML-in-Canvas does not paint a sandboxed frame's content, so inside the scene it would be blank.
import { Surface } from "@egg/blocks";
import type { Page } from "@egg/schema";

/** The page's one Embed, or one File, when its root holds nothing else. */
export function siteEmbed(page: Page) {
  const root = page.components.find((c) => c.id === "root");
  const kids = root && Array.isArray(root.children) ? root.children : [];
  if (kids.length !== 1) return null;
  const only = page.components.find((c) => c.id === kids[0]);
  return only?.component === "Embed" || (only?.component === "File" && only.file) ? only : null;
}

export function Site({ page }: { page: Page }) {
  const embed = siteEmbed(page);
  if (!embed) return null;
  return (
    <div className="site egg-surface" data-egg-panel>
      <Surface page={page} components={[{ ...embed, id: "root" }]} data={page.data} address={`page:${page.id}`} />
    </div>
  );
}
