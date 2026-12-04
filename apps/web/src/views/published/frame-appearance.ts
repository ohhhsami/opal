import { useCallback, useEffect, type RefObject } from "react";
import { useEgg } from "@egg/blocks";

/** The world and its published game frames keep their place when the home setting changes. */
export function useFrameAppearance(frame: RefObject<HTMLIFrameElement | null>, url: string | null) {
  const { dark } = useEgg();
  const send = useCallback(() => {
    if (url) frame.current?.contentWindow?.postMessage({ type: "egg:appearance", mode: dark ? "dark" : "light" }, new URL(url).origin);
  }, [url, frame, dark]);
  useEffect(send, [send]);
  return send;
}
