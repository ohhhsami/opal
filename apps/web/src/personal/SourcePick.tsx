// The source filter in a personal view's header: Opal's own pill and menu, never the browser's select.
import { Icon, Menu, Popover } from "@egg/blocks";

export function SourcePick({ sources, value, onPick }: { sources: string[]; value: string; onPick: (source: string) => void }) {
  return (
    <Popover
      className="pw-source-menu"
      trigger={(open, isOpen) => (
        <button type="button" className="egg-bare pw-source" aria-label="Filter by source" aria-expanded={isOpen} onClick={open}>
          <span>{value || "All sources"}</span>
          <Icon name="chevron-down" size={12} />
        </button>
      )}
    >
      {(close) => (
        <Menu
          items={[{ id: "", label: "All sources", icon: <Mark on={!value} /> }, ...sources.map((s) => ({ id: s, label: s, icon: <Mark on={value === s} /> }))]}
          onPick={(id) => {
            onPick(id);
            close();
          }}
        />
      )}
    </Popover>
  );
}

const Mark = ({ on }: { on: boolean }) => <span className="pw-source-mark">{on && <Icon name="check" size={12} />}</span>;
