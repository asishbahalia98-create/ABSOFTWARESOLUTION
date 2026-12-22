import React from "react";
import ReactDOM from "react-dom/client";
import AuthGate from "./AuthGate";
import "./styles.css";
import { installLanguageSupport } from "./i18n";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // App remains fully usable online if service-worker registration is unavailable.
    });
  });
}

const root = document.getElementById("root")!;
ReactDOM.createRoot(root).render(
  <React.StrictMode><AuthGate /></React.StrictMode>
);
installLanguageSupport(root);
