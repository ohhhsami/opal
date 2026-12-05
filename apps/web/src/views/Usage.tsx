// Ledger breakdowns and cumulative paid API charges. Subscription estimates stay labelled separately.
import { GroupsChart } from "@egg/blocks";
import { emptySum, type SpendKind, type SpendPeriod, type SpendReport, type SpendRow, type SpendSplit, type SpendSum } from "@egg/schema";
import { useEffect, useState } from "react";
import { get } from "../api.ts";
import { useStore } from "../state.ts";
import { Sheet } from "./overlays.tsx";
import { hatchlingName } from "../stage/Face.tsx";

const PERIODS: { id: SpendPeriod; label: string }[] = [{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }];
const SPLITS: { id: SpendSplit; label: string }[] = [{ id: "hatchlings", label: "Opal & helpers" }, { id: "modules", label: "Modules" }, { id: "kinds", label: "Activity" }, { id: "models", label: "Models" }];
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

type Part = SpendSum & { key: string; colour: number; name: string };

export function Usage() {
  const definition = useStore((s) => s.definition);
  const running = useStore((s) => s.running);
  const [period, setPeriod] = useState<SpendPeriod>("week");
  const [chart, setChart] = useState<"breakdown" | "paid">("breakdown");
  const [pickedSplit, setSplit] = useState<SpendSplit>("hatchlings");
  const [report, setReport] = useState<SpendReport | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // A run that ends has just been written down.
  useEffect(() => {
    let active = true;
    void get<SpendReport>(`/api/spend?period=${period}`).then((next) => { if (active) setReport(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [period, running]);
  if (!report) return <Sheet wide title="Usage"><div className="usage" /></Sheet>;

  // The browser can load a new build while the staging daemon is still serving the older report.
  const splits = report.models ? SPLITS : SPLITS.filter((option) => option.id !== "models");
  const split = report[pickedSplit] ? pickedSplit : "hatchlings";
  const byModel = split === "models";
  const nameOf = (id: string | null): string => {
    if (split === "kinds") return KIND[id as SpendKind] ?? "Other";
    if (byModel) return id ?? "Unknown model";
    if (id === null) return "Other";
    if (split === "modules") return definition.egg.modules.find((m) => m.id === id)?.name ?? "Other";
    return hatchlingName(definition, id);
  };
  // A colour belongs to the same thing in every bar: it is given by rank over the whole period.
  const rank = new Map(report[split].map((r, i) => [r.id, i]));
  const t = report.total;
  // With nothing priced there is still something to see: the tokens themselves.
  const priced = worth(t) > 0;
  const size = (s: SpendSum) => priced ? worth(s) : t.tokens + t.seconds > 0 ? s.tokens + s.seconds : s.cached;
  const partsOf = (rows: SpendRow[]): Part[] => rows.map((r) => ({
    ...r, key: JSON.stringify(r.id), colour: Math.min(rank.get(r.id) ?? COLOURS, COLOURS), name: nameOf(r.id),
  })).sort((a, b) => a.colour - b.colour);
  const combineRest = (parts: Part[]): Part[] => {
    const rest = parts.filter((p) => p.colour === COLOURS);
    return rest.length > 1 ? [...parts.filter((p) => p.colour < COLOURS), { ...rest.reduce<SpendSum>(plus, emptySum()), key: "more", colour: COLOURS, name: "More" }] : parts;
  };
  const top = Math.max(...report.buckets.map(size), 0);
  const hours = report.period === "day";
  const when = (at: string) => { const d = new Date(at); return hours ? d.toLocaleTimeString(undefined, { hour: "numeric" }) : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); };
  const tick = (at: string) => { const d = new Date(at); return hours ? d.toLocaleTimeString(undefined, { hour: "numeric" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  const ends = report.buckets.length - 1;
  const shown = over === null ? null : report.buckets[over];
  const tipParts = shown ? partsOf(shown.parts[split]) : [];
  // Put the tip on the far side so the bar stays in view.
  const left = over !== null && over > ends / 2;

  return (
    <Sheet wide title="Usage">
      <div className="usage">
        <div className="usage-picks"><Seg value={period} options={PERIODS} onPick={setPeriod} /><Seg value={chart} options={[{ id: "breakdown", label: "Breakdown" }, { id: "paid", label: "Paid to date" }]} onPick={setChart} />
          {chart === "breakdown" && <Seg value={split} options={splits} onPick={setSplit} />}</div>
        <div className="usage-total">
          <span className="usage-figure egg-num">{chart === "paid" ? usd(t.paid) : priced ? usd(worth(t)) : count(t.tokens)}</span>
          <span className="usage-facts egg-ink-2 egg-num">
            {chart === "breakdown" && t.paid > 0 && <span>Paid {usd(t.paid)}</span>}
            {t.plan > 0 && <span>Plan, at API rates {usd(t.plan)}</span>}
            {t.tokens > 0 && <span>{count(t.tokens)} tokens</span>}
            {t.cached > 0 && <span>{count(t.cached)} cached</span>}
            {t.seconds > 0 && <span>{minutes(t.seconds)} voice</span>}
            {t.unpriced > 0 && priced && <span>{count(t.unpriced)} unpriced</span>}
          </span>
        </div>
        {chart === "paid" ? <GroupsChart kind="running-total" height={180} format={usd} groups={report.buckets
          .filter((b) => new Date(b.at).getTime() <= Date.now())
          .map((b) => ({ key: b.at, label: tick(b.at), value: b.paid }))} /> : <div className="usage-bars" data-many={report.buckets.length > 12 || undefined} onPointerLeave={() => setOver(null)}>
          {report.buckets.map((b, i) => {
            const rows = b.parts[split];
            const value = size(b);
            return (
              <div className="usage-bar" key={b.at} data-over={over === i || undefined} data-usage-only={byModel && !value && rows.length > 0 || undefined} onPointerEnter={() => setOver(rows.length ? i : null)}>
                <span className="usage-bar-fill" style={{ height: value ? `${Math.max(3, (value / top) * 100)}%` : 0 }}>
                  {combineRest(partsOf(rows)).filter((p) => size(p) > 0).reverse().map((p) => <i key={p.key} data-colour={p.colour} style={{ flex: (size(p) / value) * 100 }} />)}
                </span>
                {(i === 0 || i === ends || (hours && i === 12)) && <span className="usage-bar-name egg-ink-3 egg-num">{tick(b.at)}</span>}
              </div>
            );
          })}
          {shown && tipParts.length > 0 && (
            <div className="usage-tip egg-surface" data-side={left ? "left" : "right"} data-models={byModel || undefined} role="tooltip">
              <span className="usage-tip-head"><span>{when(shown.at)}</span><span className="egg-num">{worth(shown) > 0 ? usd(worth(shown)) : amount(shown)}</span></span>
              {(byModel ? tipParts : combineRest(tipParts)).map((p) => (
                <span className="usage-tip-row" key={p.key}>
                  <i data-colour={p.colour} /><span className="usage-tip-name">{p.name}</span>
                  <span className="egg-ink-3 egg-num">{amount(p)}</span>
                  <span className="egg-num usage-tip-cost">
                    {byModel ? <>
                      {p.paid > 0 && <span>Paid {usd(p.paid)}</span>}
                      {p.plan > 0 && <span>Plan {usd(p.plan)}</span>}
                      {p.unpriced > 0 && <span className="egg-ink-3">{p.unpriced === p.tokens ? "Unpriced" : `${count(p.unpriced)} unpriced`}</span>}
                    </> : worth(p) > 0 && usd(worth(p))}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>}
        {!rank.size && <span className="egg-ink-3 usage-none">Nothing yet</span>}
      </div>
    </Sheet>
  );
}
