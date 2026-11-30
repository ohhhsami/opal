// A big block made full. A collection view puts the control in its own bar; every other big block keeps it
// in the gutter beside it, so no control ever sits on top of content.
import { createContext, useContext } from "react";

/** Null where a block is already full, or cannot be. */
export const ExpandContext = createContext<(() => void) | null>(null);
export const useExpand = () => useContext(ExpandContext);

/** Views draw their own bar, and so place their own Full screen. */
export const OWN_BAR = new Set(["CollectionView", "Table", "Cards", "Board", "Calendar", "Timeline", "List", "Gallery"]);
