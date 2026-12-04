import versions from "./creature-thumbnails.json" with { type: "json" };

const catalogue: Readonly<Record<string, string>> = versions;

/** Built-in portraits are pre-rendered and served as versioned static files in both pickers. */
export function eggCreatureThumbnail(ref: string, base: string): string | undefined {
  if (Object.hasOwn(catalogue, ref)) return `${base}/${encodeURIComponent(ref)}.png?v=${catalogue[ref]}`;
}

/** Ask for PNGs only as their tiles enter view. The shimmer stays until the image is decoded. */
export function watchPickerPortraits(grid: HTMLElement, thumbnail: (ref: string) => string | undefined): () => void {
  const tiles = grid.querySelectorAll<HTMLElement>('[data-portrait][data-portrait-state="pending"]');
  let active = true;
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!active || !isIntersecting) continue;
      observer.unobserve(target);
      const tile = target as HTMLElement;
      const src = thumbnail(tile.dataset.portrait!);
      if (!src) {
        tile.dataset.portraitState = "failed";
        continue;
      }
      tile.setAttribute("data-portrait-visible", "");
      const picture = new Image();
      picture.alt = "";
      picture.draggable = false;
      picture.src = src;
      void picture.decode().then(() => {
        if (!active) return;
        tile.replaceChildren(picture);
        tile.dataset.portraitState = "ready";
      }, () => {
        if (active) tile.dataset.portraitState = "failed";
      });
    }
  }, { root: grid });

  for (const tile of tiles) observer.observe(tile);
  return () => {
    active = false;
    observer.disconnect();
    for (const tile of tiles) tile.removeAttribute("data-portrait-visible");
  };
}
