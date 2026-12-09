// The chat overlay grows into the chats page, and the page goes back to the overlay.
import { Icon } from "@egg/blocks";
import { go } from "../state.ts";

/** On the overlay it opens the chats page; on the page it goes back to the overlay. */
export function ChatsButton({ page }: { page: boolean }) {
  return <>
    <button type="button" className="egg-icon-button" aria-label={page ? "Back to the overlay" : "Open chats"} data-tip={page ? undefined : "Chats"} onClick={() => go({ overlay: page ? null : "chats", chat: true })}><Icon name={page ? "minimize-2" : "maximize-2"} size={14} /></button>
    {!page && <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => go({ chat: false })}><Icon name="x" size={15} /></button>}
  </>;
}
