import type { Bubble } from "@egg/schema";

/** Text and saved files in a conversation bubble. */
export function BubbleContent({ bubble }: { bubble: Bubble }) {
  return <>
    {bubble.text && <span>{bubble.text}</span>}
    {!!bubble.attachments?.length && <div className="bubble-attachments">
      {bubble.attachments.map((file) => file.mime.startsWith("image/")
        ? <a className="bubble-image" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" aria-label={file.name}><img src={`/api/files/${encodeURIComponent(file.id)}`} alt={file.name} loading="lazy" /></a>
        : <a className="bubble-file" key={file.id} href={`/api/files/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">{file.name}</a>)}
    </div>}
  </>;
}
