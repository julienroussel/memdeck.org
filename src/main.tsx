import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { languageReady } from "./i18n";
import { Provider } from "./provider";
import { eventBus } from "./services/event-bus";

declare global {
  interface Window {
    __memdeckEventBus?: typeof eventBus;
  }
}

if (new URLSearchParams(window.location.search).has("memdeck-e2e")) {
  window.__memdeckEventBus = eventBus;
}

const rootElement = document.querySelector("#root");

if (rootElement) {
  const root = createRoot(rootElement);
  const render = () => {
    root.render(
      <StrictMode>
        <Provider />
      </StrictMode>
    );
  };

  // Wait for the detected locale so non-English users never see a flash of
  // English; on failure, render with the English fallback.
  languageReady.then(render, render);
}
