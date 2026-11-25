// Which build of the page this is. A release changes it, and a page left open asks the daemon whether it still matches.

/** The build, from the address of the page's entry script. */
export const buildOf = (src: string | null | undefined): string | null => /assets\/(index-[\w-]+)\.js/.exec(src ?? "")?.[1] ?? null;
