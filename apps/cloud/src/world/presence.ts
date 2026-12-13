import { WORLD_PRESENCE, WORLD_TALK, type WorldTell } from "@egg/schema/world";
import type { Member } from "./room.ts";
import { far2 } from "./talk.ts";

type View = { ids: Set<string>; at: number; chat?: string; follow?: string; spoken?: { id: string; until: number } };
const radius2 = WORLD_PRESENCE.radius ** 2;

/** Each visitor receives a small, stable subscription independent of the room size. */
export class Presence {
  private readonly views = new Map<string, View>();
  private readonly people: ReadonlyMap<string, Member>;
  private readonly tell: (id: string, message: WorldTell) => void;

  constructor(people: ReadonlyMap<string, Member>, tell: (id: string, message: WorldTell) => void) {
    this.people = people;
    this.tell = tell;
  }

  sees(viewer: string, subject: string): boolean { return viewer === subject || !!this.views.get(viewer)?.ids.has(subject); }

  focus(id: string, chat: unknown, follow: unknown): void {
    const view = this.view(id);
    const allowed = (target: unknown, previous?: string): string | undefined =>
      typeof target === "string" && (target === previous || view.ids.has(target)) ? target : undefined;
    view.chat = allowed(chat, view.chat);
    view.follow = allowed(follow, view.follow);
  }

  spoken(to: Member, from: string, now: number): void {
    this.view(to.id).spoken = { id: from, until: now + WORLD_TALK.saySeconds * 1000 };
    this.refresh(to, now, true);
  }

  change(me: Member, now: number, first: boolean): void {
    this.refresh(me, now, first);
    const message = { type: "person", person: person(me) } as const;
    for (const viewer of this.people.values()) {
      if (!viewer.here || viewer === me) continue;
      const saw = this.sees(viewer.id, me.id);
      if (first || saw || !this.view(viewer.id).ids.size) this.refresh(viewer, now, first);
      if (saw && this.sees(viewer.id, me.id)) this.tell(viewer.id, message);
    }
  }

  leave(id: string, now: number): void {
    this.views.delete(id);
    for (const viewer of this.people.values()) if (viewer.here && this.sees(viewer.id, id)) this.refresh(viewer, now, true);
  }

  reset(now: number): void {
    for (const viewer of this.people.values()) if (viewer.here) this.refresh(viewer, now, true, true);
  }

  private view(id: string): View {
    let view = this.views.get(id);
    if (!view) { view = { ids: new Set(), at: -Infinity }; this.views.set(id, view); }
    return view;
  }

  private refresh(viewer: Member, now: number, force = false, snapshot = false): void {
    const view = this.view(viewer.id);
    if (!force && now - view.at < WORLD_PRESENCE.refreshMs) return;
    snapshot ||= view.at === -Infinity;
    view.at = now;
    const candidates: { member: Member; priority: number; distance: number }[] = [];
    for (const member of this.people.values()) {
      if (!member.here || member === viewer) continue;
      const distance = far2(viewer, member);
      if (distance > radius2) continue;
      const priority = Number(member.id === view.follow || member.id === view.chat || (view.spoken?.id === member.id && view.spoken.until > now));
      // Small changes in distance should not replace avatars at the edge of a crowd.
      candidates.push({ member, priority, distance: view.ids.has(member.id) ? distance * 0.9 : distance });
    }
    candidates.sort((a, b) => b.priority - a.priority || a.distance - b.distance || a.member.id.localeCompare(b.member.id));
    const next = candidates.slice(0, WORLD_PRESENCE.avatars).map(({ member }) => member);
    const ids = new Set(next.map((member) => member.id));
    if (snapshot) this.tell(viewer.id, { type: "people", people: next.map(person) });
    else {
      for (const id of view.ids) if (!ids.has(id)) this.tell(viewer.id, { type: "gone", id });
      for (const member of next) if (!view.ids.has(member.id)) this.tell(viewer.id, { type: "person", person: person(member) });
    }
    view.ids = ids;
  }
}

export const person = (m: Member) => ({ id: m.id, name: m.name, x: m.x, y: m.y, z: m.z, heading: m.heading, moving: m.moving, look: m.look, ...(m.guest ? { guest: true as const } : {}) });
