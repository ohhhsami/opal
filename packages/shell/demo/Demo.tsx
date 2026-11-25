import { useEffect, useState } from "react";
import { Panel, Room, SPECIES, tileColour } from "../src/index.ts";
import type { Level, Moment, RoomObject, Slot, Stage } from "../src/index.ts";
import "./demo.css";
import { installSpike } from "./spike.ts";

const PAGES = ["notes", "list", "board"] as const;
// The mock cannot lay out canvas children, so it needs heights spelled out.
const MOCK = new URLSearchParams(location.search).has("mock");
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
  const [birds, setBirds] = useState(Number(new URLSearchParams(location.search).get("birds") ?? 1));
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

  const objects: RoomObject[] = [
    { id: "egg", kind: "egg", label: "Egg", stage: STAGES[stage] },
    { id: "people", kind: "module", icon: "users", label: "People", color: tileColour(undefined, 0), dot: true },
    { id: "plans", kind: "module", icon: "calendar", label: "Plans", color: tileColour(undefined, 1) },
    { id: "health", kind: "module", icon: "heart", label: "Health", color: tileColour(undefined, 2) },
    ...Array.from({ length: birds }, (_, i): RoomObject => ({
      id: `bird${i}`,
      kind: "hatchling",
      species: SPECIES[(i + 1) % SPECIES.length],
      label: i === 0 ? "First" : `Hatchling ${i + 1}`,
      stage: STAGES[Math.min(4, i + 1 + (i === 0 ? stage - 1 : 0))],
      busy: i === 0,
    })),
  ];

  const focusKey = level === "room" ? "" : level === "module" ? module : level === "page" ? PAGES[page]! : `r${record}`;
  const inside = level !== "room";
  const go = (l: Level) => () => setLevel(l);

  return (
    <div className="demo">
      <Room
        accent="#f2a93b"
        dark={dark}
        objects={objects}
        level={level}
        focusKey={focusKey}
        moment={moment}
        onPick={(id) => {
          if (id === "egg") {
            setStage((s) => (s + 1) % 5);
            setMoment({ kind: "growth", object: "egg", key: `g${Date.now()}` });
          } else if (id === "people" || id === "plans") {
            setModule(id);
            setLevel("module");
          }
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
        <button onClick={() => (setBirds((b) => b + 1), setMoment({ kind: "arrival", object: `bird${birds}`, key: `a${Date.now()}` }))}>stork</button>
        <button onClick={() => setDark((d) => !d)}>dark</button>
        <output>{hud}</output>
      </nav>
    </div>
  );
}
