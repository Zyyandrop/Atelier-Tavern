/// <reference types="vite/client" />

import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/source-serif-4/index.css";
import "@fontsource-variable/source-serif-4/wght-italic.css";
import notoSerifRanges from "@fontsource/noto-serif-sc/unicode.json";
import "lxgw-wenkai-webfont/lxgwwenkai-regular.css";
import sourceSerifLicense from "@fontsource-variable/source-serif-4/LICENSE?url";
import notoSerifLicense from "@fontsource/noto-serif-sc/LICENSE?url";
import wenkaiLicense from "lxgw-wenkai-webfont/OFL.txt?url";
import App from "./App";
import { UiLanguageProvider } from "./components/UiLanguage";
import "./index.css";

// Target browsers support WOFF2. Keep Fontsource's Unicode ranges without also bundling its WOFF fallbacks.
const serifFiles = import.meta.glob<string>([
  "../node_modules/@fontsource/noto-serif-sc/files/*-{400,600}-normal.woff2",
  "!../node_modules/@fontsource/noto-serif-sc/files/*-chinese-simplified-*.woff2",
], { eager: true, import: "default", query: "?url" });

for (const [file, url] of Object.entries(serifFiles)) {
  const [, subset, weight] = /noto-serif-sc-(.+)-(400|600)-normal\.woff2$/.exec(file)!;
  const rangeKey = /^\d+$/.test(subset) ? `[${subset}]` : subset;
  const unicodeRange = (notoSerifRanges as Record<string, string>)[rangeKey];
  if (!unicodeRange) continue;
  document.fonts.add(new FontFace("Noto Serif SC", `url("${url}") format("woff2")`, {
    display: "swap", weight, unicodeRange,
  }));
}

for (const href of [sourceSerifLicense, notoSerifLicense, wenkaiLicense]) {
  const license = document.createElement("link");
  license.rel = "license";
  license.href = href;
  document.head.append(license);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <UiLanguageProvider>
      <App />
    </UiLanguageProvider>
  </React.StrictMode>
);
