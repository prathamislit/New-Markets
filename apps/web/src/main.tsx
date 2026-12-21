/// <reference types="vite/client" />
import React from "react";
import {createRoot} from "react-dom/client";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.DEV) {
  void import("./App").then(({default: App}) => root.render(<App />));
} else {
  root.render(<main><h1>NSE Research</h1><p>Research unavailable. Awaiting verified publication.</p></main>);
}
