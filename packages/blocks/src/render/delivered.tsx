// Delivered content: a lead, points and facts. Each is read at a glance, and edited in place like any text.
import { EditText } from "../core/edit-text.tsx";
import { Icon } from "../core/icon.tsx";
import type { BlockProps } from "../core/registry.ts";
import { useSurface } from "../core/runtime.ts";

type Tone = "green" | "amber" | "red" | "blue" | "violet";
type Point = { label: string; icon?: string; tone?: Tone; text?: string };
type Fact = { label: string; value: string; tone?: Tone };

/** An icon for a point that names none, from what its tone means. */
const TONE_ICON: Record<Tone, string> = { green: "check-circle", amber: "flag", red: "shield", blue: "bookmark", violet: "sparkles" };

export function Lead({ c }: BlockProps<{ text: string }>) {
  const s = useSurface();
  return <EditText className="egg-lead" multiline value={c.text} disabled={!s.editable} onCommit={(text) => s.patch(c.id, { text }, "Edit")} />;
}

export function Points({ c }: BlockProps<{ items: Point[]; look?: "list" | "grid" }>) {
  const s = useSurface();
  const set = (i: number, next: Partial<Point>) => s.patch(c.id, { items: c.items.map((p, j) => (j === i ? { ...p, ...next } : p)) }, "Edit");
  return (
    <ul className="egg-points" data-look={c.look ?? "list"}>
      {c.items.map((p, i) => (
        <li key={i} className="egg-point" data-tone={p.tone ?? "blue"}>
          <span className="egg-point-icon"><Icon name={p.icon ?? TONE_ICON[p.tone ?? "blue"]} size={16} /></span>
          <span className="egg-point-words">
            <EditText className="egg-point-label" value={p.label} disabled={!s.editable} onCommit={(label) => set(i, { label })} />
            {p.text !== undefined && <EditText className="egg-point-text" multiline value={p.text} disabled={!s.editable} onCommit={(text) => set(i, { text })} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Facts({ c }: BlockProps<{ items: Fact[] }>) {
  const s = useSurface();
  const set = (i: number, next: Partial<Fact>) => s.patch(c.id, { items: c.items.map((f, j) => (j === i ? { ...f, ...next } : f)) }, "Edit");
  return (
    <dl className="egg-facts">
      {c.items.map((f, i) => (
        <div key={i} className="egg-fact" data-tone={f.tone}>
          <dt><EditText value={f.label} disabled={!s.editable} onCommit={(label) => set(i, { label })} /></dt>
          <dd><EditText value={f.value} disabled={!s.editable} onCommit={(value) => set(i, { value })} /></dd>
        </div>
      ))}
    </dl>
  );
}
