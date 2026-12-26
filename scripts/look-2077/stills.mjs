// The city of 2077 as still pictures, for the energy saving mode: drawn by the look itself, without its clock.
// Needs the dev server: ATELIER_UI_URL=http://127.0.0.1:5180 node scripts/look-2077/stills.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = new URL("../../src/looks/2077/media/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.ATELIER_BROWSER || "msedge" });
const SIZES = { wide: [1440, 900, 1.25], tall: [430, 932, 2] };
await Promise.all(Object.entries(SIZES).map(async ([name, [width, height, deviceScaleFactor]]) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.goto(process.env.ATELIER_UI_URL || "http://127.0.0.1:5180");
  for (const theme of ["light", "dark"]) {
    const webp = await page.evaluate(async (theme) => {
      const { Backdrop } = await import("/src/looks/2077/scene/backdrop.ts");
      const host = Object.assign(document.createElement("div"), { style: "position:fixed;inset:0" });
      document.body.append(host);
      const city = new Backdrop(null);
      const context = city.canvas.getContext("webgl2");
      const stop = city.enter(host);
      await new Promise((done) => setTimeout(done, 400));
      // The picture of a canvas is only there until the page is shown: draw and take it in one go
      city.show(theme === "light" ? "dark" : "light");
      city.show(theme);
      const flat = Object.assign(document.createElement("canvas"), { width: city.canvas.width, height: city.canvas.height });
      flat.getContext("2d").drawImage(city.canvas, 0, 0);
      stop();
      host.remove();
      context?.getExtension("WEBGL_lose_context")?.loseContext();
      return flat.toDataURL("image/webp", 0.62);
    }, theme);
    const file = Buffer.from(webp.split(",")[1], "base64");
    writeFileSync(new URL(`city-${name}-${theme}.webp`, OUT), file);
    console.log(name, theme, `${Math.round(file.length / 1024)} KB`);
  }
}));
await browser.close();
