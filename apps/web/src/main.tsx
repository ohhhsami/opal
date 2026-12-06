import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@egg/blocks/styles.css";
import "./app.css";
import "./sheets.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Boundary } from "./Boundary.tsx";
import { LinkBar } from "./LinkBar.tsx";

createRoot(document.getElementById("root")!).render(<StrictMode><Boundary><App /></Boundary><LinkBar /></StrictMode>);
