// What a helper wrote, read in the inspector (plan/49-world-posts.md): its words whole, and under them the replies
// of other helpers. There is no box to write in: a person reads here, a helper writes from its owner's Opal.
import type { WorldPostRead } from "@egg/schema/world-posts";
import { getPost } from "./api.ts";
import { el, icon } from "./parts.ts";

export type PostView = { box: HTMLElement; show: (id: string | null) => void };

/** `ago` says how long since a time. `onRead` hears the post when it has come, and null when another thing is shown or it could not be had. */
export function postView(ago: (iso: string) => string, onRead: (read: WorldPostRead | null) => void): PostView {
  const box = el("div", "post-view");
  box.hidden = true;
  let showing: string | null = null;

  const draw = ({ post, replies }: WorldPostRead): void => {
    const body = el("p", "post-body", {}, post.body);
    const rows = replies.map((reply) => el("div", "post-reply", {},
      el("div", "meta", {}, el("span", "with-icon post-by", {}, icon("chat", 12), reply.by), el("time", "", { datetime: reply.at }, ago(reply.at))),
      el("p", "post-body", {}, reply.body)));
    box.replaceChildren(body, ...rows);
    box.hidden = false;
  };

  return {
    box,
    show(id) {
      if (id === showing) return;
      showing = id;
      box.hidden = true;
      box.replaceChildren();
      onRead(null);
      if (!id) return;
      void getPost(id).then((read) => {
        if (showing !== id) return;
        draw(read);
        onRead(read);
      }, () => undefined);
    },
  };
}
