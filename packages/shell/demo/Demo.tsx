import { useEffect, useState } from "react";
import { Panel, Room, SPECIES } from "../src/index.ts";
import type { BoardRow, Level, Moment, RoomObject, Slot, Stage } from "../src/index.ts";
import "./demo.css";
import { installSpike } from "./spike.ts";

const PAGES = ["notes", "list", "board"] as const;
// The mock cannot lay out canvas children, so it needs heights spelled out.
const MOCK = new URLSearchParams(location.search).has("mock");

/** A stand-in for a computer's live screen: a desktop with a window whose bar fills, and a pointer going round. */
function fakeDesktop(hue: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 400;
  const ctx = c.getContext("2d")!;
  const draw = () => {
    const t = performance.now() / 1000;
    ctx.fillStyle = `hsl(${hue} 80% 70%)`;
    ctx.fillRect(0, 0, 640, 400);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(60, 50, 420, 280);
    ctx.fillStyle = `hsl(${hue} 70% 45%)`;
    ctx.fillRect(60, 50, 420, 28);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = "#c9d2ff"; ctx.fillRect(84, 100 + i * 34, 80 + ((i * 97 + Math.floor(t * 3)) % 260), 14); }
    ctx.fillStyle = "#21c26b";
    ctx.fillRect(84, 300, ((t * 60) % 372), 12);
    ctx.fillStyle = "#1b1b3a";
    ctx.beginPath();
    const x = 320 + Math.cos(t) * 180, y = 200 + Math.sin(t * 1.3) * 110;
    ctx.moveTo(x, y); ctx.lineTo(x + 14, y + 20); ctx.lineTo(x + 4, y + 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `hsl(${hue} 60% 30%)`;
    ctx.fillRect(0, 376, 640, 24);
  };
  setInterval(draw, 100);
  draw();
  return c;
}
const desktops = new Map<string, HTMLCanvasElement>();
const FAKE_SCREENS = {
  watch: () => undefined,
  // The first three TVs get a live picture, as in the app; the rest stay quiet.
  canvas: (id: string) => {
    if (!["bird1", "bird2", "bird3"].includes(id)) return null;
    if (!desktops.has(id)) desktops.set(id, fakeDesktop(id.length * 37 + Number(id.slice(-1)) * 70));
    return desktops.get(id)!;
  },
};
const tall = (h: number) => (MOCK ? h : undefined);
const STAGES: Stage[] = ["egg", "hatched", "fledgling", "flying", "soaring"];
const PEOPLE = [
  ["Ada", "Design", "Mon"],
  ["Lin", "Build", "Tue"],
  ["Theo", "Owner", "Wed"],
];

function slotFor(i: number, focus: number): Slot {
  return i === focus ? "focus" : i === focus - 1 ? "left" : i === focus + 1 ? "right" : "hidden";
}

export function Demo() {
  const [level, setLevel] = useState<Level>("room");
  const [module, setModule] = useState("people");
  const [page, setPage] = useState(1);
  const [record, setRecord] = useState(0);
  const [dark, setDark] = useState(false);
  const [stage, setStage] = useState(1);
  const [birds, setBirds] = useState(Number(new URLSearchParams(location.search).get("birds") ?? 5));
  // Those the bus has brought since the page opened. `?arrive=work` gives each a run going, `tv` a computer at work, `rest` nothing ahead.
  const [arrivals, setArrivals] = useState<Moment[]>([]);
  const [first] = useState(birds);
  const [working, setWorking] = useState(Number(new URLSearchParams(location.search).get("work") ?? -1));
  const q = new URLSearchParams(location.search);
  const arrive = q.get("arrive");
  const [talking, setTalking] = useState(Number(q.get("talks") ?? 0));
  // `?tv=2`: the first two after the first have their computer at work. `?workers=3`: three at the boards.
  const tvs = Number(q.get("tv") ?? 0);
  const workers = Number(q.get("workers") ?? 0);
  const [moment, setMoment] = useState<Moment | null>(() =>
    new URLSearchParams(location.search).has("launch") ? { kind: "first-launch", object: "egg", key: "launch" } : null,
  );
  const [hud, setHud] = useState("");

  useEffect(() => installSpike(), []);
  useEffect(() => {
    const id = setInterval(() => {
      const shell = (window as unknown as { __eggShell?: { path: string; fps: number } }).__eggShell;
      if (shell) setHud(`${shell.path} ${shell.fps}`);
    }, 500);
    return () => clearInterval(id);
  }, []);

  // The room holds hatchlings only. The first stands where the egg was, and grows when picked.
  const NAMES = ["First", "Pip", "Wren", "Moss", "Juno", "Olive", "Kit"];
  const objects: RoomObject[] = Array.from({ length: birds }, (_, i): RoomObject => ({
    id: i === 0 ? "egg" : `bird${i}`,
    kind: i === 0 && stage === 0 ? "egg" : "hatchling",
    // With nothing chosen each is the figure its seed gives, as in the app. `?egg=Name` is another egg's seeds,
    // `?body=fox` gives all of them one body, `?bodies=banner,kid,fox` those in turn (to see their trails side
    // by side), `?ten` the ten sculpted creatures in turn.
    species: q.has("ten") ? SPECIES[(i + 2) % SPECIES.length] : (q.get("bodies")?.split(",")[i] ?? q.get("body") ?? undefined),
    seed: `${q.get("egg") ?? "Demo"}:${i === 0 ? "h_first" : `h_${i}`}`,
    label: NAMES[i] ?? `Helper ${i + 1}`,
    stage: STAGES[i === 0 ? stage : i >= first ? 1 : 1 + (i % 4)],
    busy: i === working || (i > tvs && i <= tvs + workers) || (i >= first && arrive === "work"),
    computer: (i > 0 && i <= tvs) || (i >= first && arrive === "tv"),
    resting: (i === 5 && i > tvs + workers && i < first) || (i >= first && arrive === "rest"),
  }));
  const board: BoardRow[] = [
    ...(working >= 0 ? [{ id: "now", who: objects[working]!.id, text: "Tidy what is new", now: true }] : []),
    ...objects.filter((o) => o.busy && o.id !== objects[working]?.id).map((o) => ({ id: `now-${o.id}`, who: o.id, text: "Tidy what is new", now: true })),
    ...objects.filter((o) => o.computer).map((o) => ({ id: `pc-${o.id}`, who: o.id, text: "Research flour prices", now: true })),
    { id: "a", who: "bird1", text: "Check supplier prices", when: "09:00" },
    { id: "b", who: "bird2", text: "Daily care", when: "09:00" },
    { id: "c", who: "egg", text: "Review the week and offer one better layout", when: "Thu 07:00" },
    { id: "d", who: "bird3", text: "Ground places", when: "Mon 08:30" },
    // `?rows=20` adds lines, to see the board past what it holds.
    ...Array.from({ length: Number(new URLSearchParams(location.search).get("rows") ?? 0) }, (_, i) => ({ id: `x${i}`, who: "bird1", text: `Routine ${i + 1}`, when: "Fri 10:00" })),
  ].filter((r) => objects.some((o) => o.id === r.who));

  /** `n` newcomers at once: they come on one bus. */
  const bus = (n: number) => {
    setBirds((b) => b + n);
    setArrivals((a) => [...a, ...Array.from({ length: n }, (_, k): Moment => ({ kind: "arrival", firstBus: birds === 0, object: birds + k === 0 ? "egg" : `bird${birds + k}`, key: `a${Date.now()}:${k}` }))]);
  };

  const focusKey = level === "room" ? "" : level === "module" ? module : level === "page" ? PAGES[page]! : `r${record}`;
  const inside = level !== "room";
  const go = (l: Level) => () => setLevel(l);

  return (
    <div className="demo">
      <Room
        accent="#f2a93b"
        dark={dark}
        objects={objects}
        board={board}
        meetings={talking ? [{ id: `talk${talking}`, who: ["egg", "bird1", "bird2"] }, ...(talking > 1 ? [{ id: `more${talking}`, who: ["bird3", "bird4"] }] : []), ...(talking > 2 ? [{ id: `third${talking}`, who: ["bird5", "bird6"] }] : [])] : []}
        screens={FAKE_SCREENS}
        onScreenPick={(id) => setHud(`screen ${id}`)}
        onBoardPick={(row) => setHud(`picked ${row.text}`)}
        level={level}
        focusKey={focusKey}
        moment={moment}
        arrivals={arrivals}
        onPick={(id) => {
          if (id === "egg") {
            setStage((s) => (s + 1) % 5);
            setMoment({ kind: "growth", object: "egg", key: `g${Date.now()}` });
          } else setWorking((w) => (objects[w]?.id === id ? -1 : objects.findIndex((o) => o.id === id)));
        }}
      >
        {!inside ? (
          <Panel id="command" slot="focus" width={460} height={tall(68)}>
            <div className="pad row">
              <input id="ask" placeholder="Ask" />
            </div>
          </Panel>
        ) : null}
        {inside
          ? PAGES.map((name, i) => (
              <Panel key={`${module}/${name}`} id={`${module}/${name}`} slot={slotFor(i, page)} width={name === "list" ? 640 : 480} height={tall(name === "list" ? 264 : 215)}>
                {name === "list" ? (
                  <div className="pad">
                    <h2 contentEditable suppressContentEditableWarning id="title">
                      {module === "people" ? "People" : "Plans"}
                    </h2>
                    <input id="field" placeholder="Name" defaultValue="" />
                    <table>
                      <tbody>
                        {PEOPLE.map((row, r) => (
                          <tr
                            key={row[0]}
                            onClick={() => {
                              setRecord(r);
                              setPage(1);
                              setLevel("record");
                            }}
                          >
                            {row.map((cell) => (
                              <td key={cell}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="pad" onClick={() => (setPage(i), setLevel("page"))}>
                    <h2>{name === "notes" ? "Notes" : "Board"}</h2>
                    <textarea rows={5} defaultValue="" placeholder="…" />
                  </div>
                )}
              </Panel>
            ))
          : null}
        {level === "record" ? (
          <Panel id={`record/${record}`} slot="peek" width={380} height={tall(190)}>
            <div className="pad">
              <h2>{PEOPLE[record]![0]}</h2>
              <input id="role" defaultValue={PEOPLE[record]![1]} />
              <button type="button" onClick={go("page")}>
                Done
              </button>
            </div>
          </Panel>
        ) : null}
      </Room>

      <nav className="bar">
        <button onClick={go("room")}>room</button>
        <button onClick={go("module")}>module</button>
        <button onClick={go("page")}>page</button>
        <button onClick={go("record")}>record</button>
        <button onClick={() => (setPage((p) => Math.max(0, p - 1)), inside || setLevel("page"))}>‹</button>
        <button onClick={() => (setPage((p) => Math.min(2, p + 1)), inside || setLevel("page"))}>›</button>
        <button onClick={() => bus(1)}>bus</button>
        <button onClick={() => bus(3)}>bus 3</button>
        <button onClick={() => setWorking((w) => (w + 2) % (birds + 1) - 1)}>work</button>
        <button onClick={() => setTalking((t) => (t + 1) % 3)}>talk</button>
        <button onClick={() => setDark((d) => !d)}>dark</button>
        <output>{hud}</output>
      </nav>
    </div>
  );
}
