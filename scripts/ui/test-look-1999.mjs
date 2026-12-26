// The 1999 look: colours that can be read, and a scene that always ends on the open section.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const NAMES = ["chat", "discover", "studio", "settings"];
// What is written on what: the desk and its cloth, dark card stock, ivory paper, rust
const PAIRS = Object.entries({
  bg: ["text", "text-2", "muted", "accent", "picked", "gilt"],
  surface: ["text", "muted", "accent", "danger", "picked"],
  "surface-2": ["text", "text-2", "muted", "success", "warn"],
  "stock-lit": ["text", "text-2", "muted", "picked", "gilt"],
  "paper-far": ["ink", "ink-2", "ink-3", "ink-rust"],
  primary: ["on-primary"],
  rust: ["on-rust"],
  accent: ["on-accent"],
}).flatMap(([below, inks]) => inks.map((ink) => [ink, below]));
for (const theme of ["dark", "light"]) {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const { page, errors, close } = await openAtelier({ look: "1999", theme, size: "phone", reducedMotion });
    await offline(page);
    try {
      const shows = (name) => page.waitForFunction((n) => document.querySelector(".scene-1999")?.dataset.shows === n, name, { timeout: 15_000 });
      const tap = (name) => page.evaluate((i) => document.querySelectorAll(".nav-item")[i].click(), NAMES.indexOf(name));
      await shows("chat");
      if (reducedMotion === "reduce") { await tap("studio"); await shows("studio"); continue; }
      const low = await page.evaluate((pairs) => {
        const probe = document.body.appendChild(document.createElement("i"));
        const light = (name) => {
          probe.style.color = `var(--${name})`;
          const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g).map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        return pairs.map(([a, b]) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return [a, b, (x + 0.05) / (y + 0.05)]; }).filter(([, , c]) => c < 4.5);
      }, PAIRS);
      assert.deepEqual(low, [], `${theme}: too little contrast`);
      for (const name of ["discover", "settings", "chat"]) { await tap(name); await shows(name); }
      // Turned back, turned to a third, and a burst, at any moment of the change
      for (const gap of [60, 150, 330, 520]) {
        for (const way of [["studio", "chat"], ["discover", "settings"], ["studio", "discover", "chat"]]) {
          for (const name of way) { await tap(name); await page.waitForTimeout(gap); }
          await shows(way.at(-1));
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  }
}
