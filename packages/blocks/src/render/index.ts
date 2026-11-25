// Importing this file registers every renderer.
import "./layout.tsx";
import "./summary.tsx";
import "./collection.tsx";
import "./record.tsx";
import "./input.tsx";
import "./app-blocks.tsx";
import "./content-index.ts";

export { ViewBody } from "./collection.tsx";
export { RecordBody, Properties } from "./record.tsx";
export { Crumbs, Marker, openHit, ProposalMain, ProposalRow, SearchBox } from "./app-blocks.tsx";
export { formatNumber } from "./summary.tsx";
export { GroupsChart } from "./layouts/groups-chart.tsx";
export { StageGlyph } from "../core/stage-glyph.tsx";
export { parseMermaid, renderMermaid } from "./diagram.tsx";
export { EmbedFrame } from "./media.tsx";
