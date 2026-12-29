import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { keepAppFresh } from "./data/keepAppFresh.ts";
import { applyTheme, loadTheme } from "./lib/theme.ts";
import { ErrorBoundary } from "./ui/ErrorBoundary.tsx";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/controls.css";
import "./styles/today.css";
import "./styles/news.css";
import "./styles/depot.css";

applyTheme(loadTheme());
keepAppFresh();

const root = document.getElementById("root");
if (root === null) throw new Error("Element #root fehlt in index.html");

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
