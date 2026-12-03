import { Icon } from "@egg/blocks";
import { type Bubble, CHANNEL_INFO } from "@egg/schema";
import { Linked } from "./Linked.tsx";

/** Text and saved files in a conversation bubble. */
export function BubbleContent({ bubble }: { bubble: Bubble }) {
  return <>
    {bubble.text && <span><Linked text={bubble.text} /></span>}
    {!!bubble.attachments?.length && <div className="bubble-attachments">
      {bubble.attachments.map((file) => file.mime.startsWith("image/")
        ? <a className="bubble-image" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" aria-label={file.name}><img src={`/api/files/${encodeURIComponent(file.id)}`} alt={file.name} loading="lazy" /></a>
        : <a className="bubble-file" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">{file.name}</a>)}
    </div>}
    {bubble.channel && <span className="bubble-channel"><Icon name="message-circle" size={11} />{CHANNEL_INFO[bubble.channel]?.name ?? bubble.channel}</span>}
  </>;
}
