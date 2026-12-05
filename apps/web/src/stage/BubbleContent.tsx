import { Icon } from "@egg/blocks";
import { type Bubble, CHANNEL_INFO } from "@egg/schema";
import { isChatUpdate } from "./chat-transcript.ts";
import { ViewOffer } from "../personal/ViewOffer.tsx";
import { Linked } from "./Linked.tsx";

export function ChatUpdates({ bubbles }: { bubbles: Bubble[] }) {
  const updates = bubbles.filter(b => isChatUpdate(b) && !b.mark);
  if (!updates.length) return null;
  return <details className="chat-updates">
    <summary>Updates ({updates.length})</summary>
    {updates.map(b => <div key={b.id} className="bubble" data-who={b.who}><BubbleContent bubble={b} /></div>)}
  </details>;
}

/** Text and saved files in a conversation bubble. */
export function BubbleContent({ bubble }: { bubble: Bubble }) {
  const labels = { review: "Review", task: "Task", approval: "Approval", bus: "Arrival", schedule: "Routine", growth: "Growth", action: "Action", computer: "Computer", message: "Helper message" };
  return <>
    {bubble.source && bubble.source !== "chat" && <span className="bubble-topic">{labels[bubble.source]}</span>}
    {bubble.personalView
      ? <ViewOffer place={bubble.personalView} conversation />
      : bubble.text && <span><Linked text={bubble.text} /></span>}
    {!!bubble.attachments?.length && <div className="bubble-attachments">
      {bubble.attachments.map((file) => file.mime.startsWith("image/")
        ? <a className="bubble-image" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" aria-label={file.name}><img src={`/api/files/${encodeURIComponent(file.id)}`} alt={file.name} loading="lazy" /></a>
        : <a className="bubble-file" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">{file.name}</a>)}
    </div>}
    {bubble.channel && <span className="bubble-channel"><Icon name="message-circle" size={11} />{CHANNEL_INFO[bubble.channel]?.name ?? bubble.channel}</span>}
  </>;
}
