// Ticks in the personal workspace: a list's items and a task's circle. Both use Opal's own checkbox, never the browser's.
import { Icon } from "@egg/blocks";
import type { PersonalRow } from "@egg/schema";
import { act, openOriginal } from "./store.ts";

export function ListChildren({ row, offline }: { row: PersonalRow; offline?: boolean }) {
  return (
    <ul className="pw-children">
      {row.children?.map((x) => (
        <li className="pw-child" key={x.id} data-done={x.checked || undefined}>
          {x.checked !== undefined && (
            <button
              type="button"
              role="checkbox"
              aria-checked={!!x.checked}
              aria-label={x.title}
              className="egg-bare egg-check-rest"
              data-on={x.checked || undefined}
              disabled={offline}
              onClick={() =>
                void act(row, "check", {
                  child: x.id,
                  childRevision: x.revision,
                  checked: !x.checked,
                  ...(x.occurrence ? { childOccurrence: x.occurrence } : {}),
                })
              }
            >
              {x.checked && <Icon name="check" size={12} />}
            </button>
          )}
          <button className="egg-bare" onClick={() => openOriginal({ kind: "record", id: x.id })}>
            {x.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function TaskCheck({ row, offline }: { row: PersonalRow; offline?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!row.checked}
      className="egg-bare focus-mark focus-check"
      disabled={offline}
      aria-label={(row.checked ? "Reopen " : "Complete ") + row.title}
      onClick={() => void act(row, row.checked ? "undone" : "done")}
    >
      <Icon name={row.checked ? "check-circle" : "circle"} size={17} />
    </button>
  );
}
