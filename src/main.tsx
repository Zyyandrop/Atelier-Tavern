import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { UiLanguageProvider } from "./components/UiLanguage";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <UiLanguageProvider>
      <App />
    </UiLanguageProvider>
  </React.StrictMode>
);
