// One collection, many presentations. Importing this file registers every layout.
import { registerLayout } from "../../core/layouts.ts";
import { Board } from "./board.tsx";
import { Calendar } from "./calendar.tsx";
import { Cards } from "./cards.tsx";
import { Chart } from "./chart.tsx";
import { Gallery } from "./gallery.tsx";
import { List } from "./list.tsx";
import { Table } from "./table.tsx";
import { Timeline } from "./timeline.tsx";

registerLayout("table", Table);
registerLayout("list", List);
registerLayout("cards", Cards);
registerLayout("gallery", Gallery);
registerLayout("board", Board);
registerLayout("calendar", Calendar);
registerLayout("timeline", Timeline);
registerLayout("chart", Chart);
