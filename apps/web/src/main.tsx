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

// The Mac app (apps/desktop) is Electron: its window buttons and the strip that moves it need room at the top.
if (/\bElectron\//.test(navigator.userAgent)) document.documentElement.classList.add("egg-mac-app");

createRoot(document.getElementById("root")!).render(<StrictMode><Boundary><App /></Boundary><LinkBar /></StrictMode>);
