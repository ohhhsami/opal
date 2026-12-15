import { useEffect, useSyncExternalStore } from "react";
import type { Engine } from "../engine/engine.ts";
import { listenForPaint } from "./elementTexture.ts";
import { Motes } from "./Motes.tsx";
import type { SceneHandle } from "./mount.tsx";
import { RoomObjects } from "./objects/RoomObjects.tsx";
import { Slab } from "./Slab.tsx";
import { Studio, StudioLamps } from "./Studio.tsx";

/** The scene graph, rendered by React Three Fiber. The engine drives it; nothing here keeps state. */
export function Scene({ engine, handle }: { engine: Engine; handle: SceneHandle }) {
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);

  useEffect(() => {
    if (engine.path !== "canvas" || !engine.canvas) return;
    return listenForPaint(engine.canvas, handle.kick);
  }, [engine, handle]);

  return (
    <>
      <Studio solarTint={snap.solarTint} engine={engine} dark={snap.dark} accent={snap.accent} />
      {snap.dark && snap.level === "room" && <StudioLamps reach={snap.reach} />}
      <Motes engine={engine} handle={handle} dark={snap.dark} accent={snap.accent} />
      <RoomObjects engine={engine} snap={snap} renderer={handle.renderer} />
      {snap.panels.map((p) => (
        <Slab key={p.id} entry={p} engine={engine} handle={handle} dark={snap.dark} accent={snap.accent} />
      ))}
    </>
  );
}
