import { go } from "../state.ts";
import { Icon } from "@egg/blocks";
import { type Bubble, CHANNEL_INFO, placeNames } from "@egg/schema";
import { isChatUpdate } from "./chat-transcript.ts";
import { destination, openOriginal } from "../personal/store.ts";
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
      ? <button type="button" className="egg-button" onClick={() => {
        if (!bubble.personalOriginal) return destination(bubble.personalView!);
        if (["view","thread"].includes(bubble.personalOriginal.kind)) destination(bubble.personalView!);
        else go({chat:false, stage:"closed", overlay:null});
        openOriginal(bubble.personalOriginal, bubble.text.replace(/^Open /,""));
      }}>{bubble.personalOriginal ? bubble.text : "Open " + placeNames[bubble.personalView]}</button>
      : bubble.text && <span><Linked text={bubble.text} /></span>}
    {!!bubble.attachments?.length && <div className="bubble-attachments">
      {bubble.attachments.map((file) => file.mime.startsWith("image/")
        ? <a className="bubble-image" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" aria-label={file.name}><img src={`/api/files/${encodeURIComponent(file.id)}`} alt={file.name} loading="lazy" /></a>
        : <a className="bubble-file" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">{file.name}</a>)}
    </div>}
    {bubble.channel && <span className="bubble-channel"><Icon name="message-circle" size={11} />{CHANNEL_INFO[bubble.channel]?.name ?? bubble.channel}</span>}
  </>;
}
