// What the egg has used, and what it cost. One chart: a bar a day, each made of colours for the hatchlings,
// the modules or the activities it went on, whichever is chosen. Resting on a bar says what each colour is.
// A subscription is not charged by the token, so its figure is what the API would have asked, and says so.
import { emptySum, type SpendKind, type SpendPeriod, type SpendReport, type SpendRow, type SpendSplit, type SpendSum } from "@egg/schema";
import { useEffect, useState } from "react";
import { get } from "../api.ts";
import { useStore } from "../state.ts";
import { Sheet } from "./overlays.tsx";
import { hatchlingName } from "../stage/Face.tsx";

const PERIODS: { id: SpendPeriod; label: string }[] = [{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }];
const SPLITS: { id: SpendSplit; label: string }[] = [{ id: "hatchlings", label: "Hatchlings" }, { id: "modules", label: "Modules" }, { id: "kinds", label: "Activity" }];
const KIND: Record<SpendKind, string> = { voice: "Voice", canvas: "Canvas", build: "Building", think: "Thinking", routine: "Routines", review: "Reviews", check: "Checks", cloud: "Cloud" };
/** The most costly few get a colour each. Whatever is left shares the last one. */
const COLOURS = 5;

const worth = (s: SpendSum) => s.paid + s.plan;
const usd = (n: number) => (n > 0 && n < 0.01 ? "<$0.01" : `$${n.toFixed(n >= 100 ? 0 : 2)}`);
const count = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
const minutes = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : `${Math.max(1, Math.round(s / 60))} min`);
/** What a line used, in its own unit: tokens, or time for the voice. */
const amount = (s: SpendSum) => [s.tokens ? count(s.tokens) : "", s.cached ? `${count(s.cached)} cached` : "", s.seconds ? minutes(s.seconds) : ""].filter(Boolean).join(" · ");
const plus = (a: SpendSum, b: SpendSum): SpendSum => ({ tokens: a.tokens + b.tokens, cached: a.cached + b.cached, seconds: a.seconds + b.seconds, paid: a.paid + b.paid, plan: a.plan + b.plan, unpriced: a.unpriced + b.unpriced });

function Seg<T extends string>({ value, options, onPick }: { value: T; options: readonly { id: T; label: string }[]; onPick: (id: T) => void }) {
  return <span className="seg" role="group">{options.map((o) => <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.label}</button>)}</span>;
}

type Part = SpendSum & { colour: number; name: string };

export function Usage() {
  const definition = useStore((s) => s.definition);
  const running = useStore((s) => s.running);
  const [period, setPeriod] = useState<SpendPeriod>("week");
  const [split, setSplit] = useState<SpendSplit>("hatchlings");
  const [report, setReport] = useState<SpendReport | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // A run that ends has just been written down.
  useEffect(() => { void get<SpendReport>(`/api/spend?period=${period}`).then(setReport).catch(() => undefined); }, [period, running]);
  if (!report) return <Sheet wide title="Usage"><div className="usage" /></Sheet>;

  const nameOf = (id: string | null): string => {
    if (split === "kinds") return KIND[id as SpendKind] ?? "Other";
    if (id === null) return "Other";
    if (split === "modules") return definition.egg.modules.find((m) => m.id === id)?.name ?? "Other";
    return hatchlingName(definition, id);
  };
  // A colour belongs to the same thing in every bar: it is given by rank over the whole period.
  const rank = new Map((report[split] as SpendRow[]).map((r, i) => [r.id, i]));
  const t = report.total;
  // With nothing priced there is still something to see: the tokens themselves.
  const priced = worth(t) > 0;
  const size = (s: SpendSum) => (priced ? worth(s) : s.tokens + s.seconds);
  const partsOf = (rows: SpendRow[]): Part[] => {
    const named = rows.map((r) => ({ ...r, colour: Math.min(rank.get(r.id) ?? COLOURS, COLOURS), name: nameOf(r.id) })).sort((a, b) => a.colour - b.colour);
    const rest = named.filter((p) => p.colour === COLOURS);
    return rest.length > 1 ? [...named.filter((p) => p.colour < COLOURS), { ...rest.reduce<SpendSum>(plus, emptySum()), colour: COLOURS, name: "More" }] : named;
  };
  const top = Math.max(...report.buckets.map(size), 0);
  const hours = report.period === "day";
  const when = (at: string) => { const d = new Date(at); return hours ? d.toLocaleTimeString(undefined, { hour: "numeric" }) : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); };
  const tick = (at: string) => { const d = new Date(at); return hours ? d.toLocaleTimeString(undefined, { hour: "numeric" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  const ends = report.buckets.length - 1;
  const shown = over === null ? null : report.buckets[over];
  // The tip stays inside the chart: it hangs from the side of the bar that has room.
  const left = over !== null && over > ends / 2;

  return (
    <Sheet wide title="Usage">
      <div className="usage">
        <div className="usage-picks"><Seg value={period} options={PERIODS} onPick={setPeriod} /><Seg value={split} options={SPLITS} onPick={setSplit} /></div>
        <div className="usage-total">
          <span className="usage-figure egg-num">{priced ? usd(worth(t)) : count(t.tokens)}</span>
          <span className="usage-facts egg-ink-2 egg-num">
            {t.paid > 0 && <span>Paid {usd(t.paid)}</span>}
            {t.plan > 0 && <span>Plan, at API rates {usd(t.plan)}</span>}
            {t.tokens > 0 && <span>{count(t.tokens)} tokens</span>}
            {t.cached > 0 && <span>{count(t.cached)} cached</span>}
            {t.seconds > 0 && <span>{minutes(t.seconds)} voice</span>}
            {t.unpriced > 0 && priced && <span>{count(t.unpriced)} unpriced</span>}
          </span>
        </div>
        <div className="usage-bars" data-many={report.buckets.length > 12 || undefined} onPointerLeave={() => setOver(null)}>
          {report.buckets.map((b, i) => (
            <div className="usage-bar" key={b.at} data-over={over === i || undefined} onPointerEnter={() => setOver(size(b) ? i : null)}>
              <span className="usage-bar-fill" style={{ height: top ? `${Math.max(size(b) ? 3 : 0, (size(b) / top) * 100)}%` : 0 }}>
                {partsOf(b.parts[split]).reverse().map((p) => <i key={p.name} data-colour={p.colour} style={{ flex: (size(p) / size(b)) * 100 }} />)}
              </span>
              {(i === 0 || i === ends || (hours && i === 12)) && <span className="usage-bar-name egg-ink-3 egg-num">{tick(b.at)}</span>}
              {shown === b && (
                <div className="usage-tip egg-surface" data-side={left ? "left" : "right"} role="tooltip">
                  <span className="usage-tip-head"><span>{when(b.at)}</span><span className="egg-num">{priced ? usd(worth(b)) : amount(b)}</span></span>
                  {partsOf(b.parts[split]).map((p) => (
                    <span className="usage-tip-row" key={p.name}>
                      <i data-colour={p.colour} /><span className="usage-tip-name">{p.name}</span>
                      <span className="egg-ink-3 egg-num">{amount(p)}</span><span className="egg-num usage-tip-cost">{worth(p) > 0 ? usd(worth(p)) : ""}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        {!size(t) && <span className="egg-ink-3 usage-none">Nothing yet</span>}
      </div>
    </Sheet>
  );
}
