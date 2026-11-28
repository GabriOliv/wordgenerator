import "@gabrioliv/dossier/styles.css";
import "@gabrioliv/dossier/base.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Offline cache (PWA-02). A failed registration leaves the page working online (PWA-05).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  try {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch(() => {});
  } catch {
    // Some browsers throw on access when storage is blocked.
  }
}
