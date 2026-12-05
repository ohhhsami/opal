import { Icon } from "@egg/blocks";
import type { PersonalRow } from "@egg/schema";
import { dateOf } from "./Calendar.tsx";

export function PassCard({ row, open, details }: { row: PersonalRow; open: () => void; details: () => void }) {
  const date = row.date && dateOf(row.date);
  return (
    <article className="pw-ticket">
      <header>
        <span>
          <Icon name="credit-card" size={16} />
          {row.context}
        </span>
        <button aria-label={"Details for " + row.title} className="egg-icon-button" onClick={details}>
          <Icon name="more-horizontal" size={15} />
        </button>
      </header>
      <button type="button" className="egg-bare pw-ticket-body" onClick={open}>
        <strong>{row.title}</strong>
        {date && (
          <span className="pw-ticket-stub" aria-hidden="true">
            <small>{date.toLocaleDateString(undefined, { month: "short" })}</small>
            <b>{date.getDate()}</b>
          </span>
        )}
        {date && <time dateTime={row.date}>{date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</time>}
      </button>
      <button type="button" className="pw-ticket-action egg-bare" onClick={open}>
        <Icon name={row.code ? "credit-card" : "file-text"} size={15} />
        {row.code ? "Show code" : row.original?.kind === "file" ? "Open document" : "Open pass"}
        <Icon name="chevron-right" size={14} />
      </button>
    </article>
  );
}
export function ListMeter({ row }: { row: PersonalRow }) {
  const items = row.children?.filter((x) => x.checked !== undefined) ?? [];
  if (!items.length) return null;
  return (
    <progress className="pw-meter" max={items.length} value={items.filter((i) => i.checked).length} aria-label={row.title + " progress"} />
  );
}
