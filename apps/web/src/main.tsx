/// <reference types="vite/client" />
import React from "react";
import {createRoot} from "react-dom/client";
import {PublicShell} from "./PublicShell";
import {PrivateWorkspace} from "./PrivateWorkspace";

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.DEV) {
  void import("./App").then(({default: App}) => root.render(<App />));
} else {
  root.render(location.pathname === "/private" ? <PrivateWorkspace /> : <PublicShell />);
}
