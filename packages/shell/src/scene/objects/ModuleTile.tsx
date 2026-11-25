import { useEffect, useState } from "react";
import type { BufferGeometry } from "three/webgpu";
import { GEO, TILE_FRONT } from "./geometry.ts";
import { iconGeometry } from "./iconGeometry.ts";
import type { Materials } from "./materials.ts";

/** A module: a squircle tile in its own colour (the accent when it has none) carrying its icon as a raised solid. */
export function ModuleTile({ icon, color, mats }: { icon: string; color?: string; mats: Materials }) {
  const [glyph, setGlyph] = useState<BufferGeometry | null>(null);

  useEffect(() => {
    let live = true;
    void iconGeometry(icon).then((g) => live && setGlyph(g));
    return () => {
      live = false;
    };
  }, [icon]);

  return (
    <group position={[0, 0.44, 0]} rotation={[-0.1, 0, 0]}>
      <mesh geometry={GEO.tile} material={color ? mats.tile(color) : mats.tint} castShadow />
      {glyph ? <mesh geometry={glyph} material={mats.glyph} position={[0, 0, TILE_FRONT + 0.002]} /> : null}
    </group>
  );
}
