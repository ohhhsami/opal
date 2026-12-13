import { throughPrivateLink } from "../LinkBar.tsx";
import { go } from "../state.ts";
import { Icon } from "@egg/blocks";
import { type Bubble, type BubbleAttachment, CHANNEL_INFO, type FileLook, lookOf, placeNames } from "@egg/schema";
import { isChatUpdate } from "./chat-transcript.ts";
import { destination, openOriginal } from "../personal/store.ts";
import { openSetup } from "../views/open-setup.ts";
import { Linked } from "./Linked.tsx";

export function ChatUpdates({ bubbles }: { bubbles: Bubble[] }) {
  const updates = bubbles.filter(b => isChatUpdate(b) && !b.mark);
  if (!updates.length) return null;
  return <details className="chat-updates">
    <summary>Updates ({updates.length})</summary>
    {updates.map(b => <div key={b.id} className="bubble" data-who={b.who}><BubbleContent bubble={b} /></div>)}
  </details>;
}

const fileUrl = (id: string) => `/api/files/${encodeURIComponent(id)}`;

/** A kept file opens inside Opal, over the conversation. */
const open = (id: string) => go({ overlay: "file", subject: id });

const ICONS: Partial<Record<FileLook, string>> = { sheet: "table", slides: "image", video: "video", audio: "music", html: "code", other: "file" };

/** A file in a bubble: its name. A press opens it in Opal's own pop-up, over the conversation. */
function FileChip({ file }: { file: BubbleAttachment }) {
  return <button type="button" className="bubble-chip" onClick={() => open(file.id)}>
    <Icon name={ICONS[lookOf(file.name, file.mime)] ?? "file-text"} size={14} /><span>{file.name}</span>
  </button>;
}

/** The line a reply kept as a file is posted with. The file's name says it, so the line is not drawn. */
const SAVED_REPLY = /reply is attached\.$/;

/** Text and saved files in a conversation bubble. */
export function BubbleContent({ bubble }: { bubble: Bubble }) {
  const labels = { review: "Review", task: "Task", approval: "Approval", bus: "Arrival", schedule: "Routine", growth: "Growth", action: "Action", computer: "Computer", message: "Helper message" };
  const files = bubble.attachments ?? [];
  const text = files.length && SAVED_REPLY.test(bubble.text) ? "" : bubble.text;
  return <>
    {bubble.source && bubble.source !== "chat" && <span className="bubble-topic">{labels[bubble.source]}</span>}
    {bubble.setupGuide ? <div className="setup-guide">
      <span>{bubble.text}</span>
      <details><summary>Setup guide</summary><ol>{bubble.setupGuide.steps.map(step => <li key={step}>{step}</li>)}</ol></details>
      {!throughPrivateLink && <button type="button" className="egg-button" onClick={() => openSetup(bubble.setupGuide!.target)}>{bubble.setupGuide.target.kind === "app" ? "Open Apps" : "Open Settings"}</button>}
    </div> : bubble.personalView
      ? <button type="button" className="egg-button" onClick={() => {
        if (!bubble.personalOriginal) return destination(bubble.personalView!);
        if (["view","thread"].includes(bubble.personalOriginal.kind)) destination(bubble.personalView!);
        else go({chat:false, stage:"closed", overlay:null});
        openOriginal(bubble.personalOriginal, bubble.text.replace(/^Open /,""));
      }}>{bubble.personalOriginal ? bubble.text : "Open " + placeNames[bubble.personalView]}</button>
      : text && <span><Linked text={text} /></span>}
    {!!files.length && <div className="bubble-attachments">
      {files.map((file) => file.mime.startsWith("image/")
        ? <a className="bubble-image" key={file.id} href={fileUrl(file.id)} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); open(file.id); }} aria-label={file.name}><img src={fileUrl(file.id)} alt={file.name} loading="lazy" /></a>
        : <FileChip key={file.id} file={file} />)}
    </div>}
    {bubble.channel && <span className="bubble-channel"><Icon name="message-circle" size={11} />{CHANNEL_INFO[bubble.channel]?.name ?? bubble.channel}</span>}
  </>;
}
