import { Activity, useEffect, useState } from "react";
import { type PersonalPlace } from "@egg/schema";
import { Workspace } from "./Workspace.tsx";
import { usePersonal } from "./store.ts";

/** Revisiting a stop restores the open folder, calendar span and scrolling pane. */
export function PersonalStops({ active, hidden }: {active?:PersonalPlace;hidden:boolean}) {
  const { pins } = usePersonal();
  const [visited,setVisited] = useState<PersonalPlace[]>([]);
  useEffect(() => {
    setVisited(previous => {
      const next = previous.filter(place => pins.includes(place));
      if (active && !next.includes(active)) next.push(active);
      return next.length === previous.length && next.every((place,i) => place === previous[i]) ? previous : next;
    });
  }, [active,pins]);
  const stops = active && !visited.includes(active) ? [...visited,active] : visited;
  return stops.map(place => {
    const visible = place === active && !hidden;
    return <Activity key={place} mode={visible ? "visible" : "hidden"}>
      <Workspace place={place} hidden={!visible} />
    </Activity>;
  });
}
