// Contact sheets of the look: node scripts/look-2077/sheet.mjs parts|shell out.png
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { offline, openAtelier } from "../ui/kit.mjs";

const [what, out] = process.argv.slice(2);
const shots = [];
if (what === "parts") {
  const browser = await chromium.launch({ channel: "msedge" });
  for (const theme of ["dark", "light"]) {
    const page = await browser.newPage({ viewport: { width: 860, height: 1180 } });
    page.on("pageerror", (e) => console.log(String(e)));
    await page.goto(`${process.env.ATELIER_UI_URL}/scripts/look-2077/parts.html?theme=${theme}`);
    await page.locator(".composer").waitFor();
    await page.waitForTimeout(600);
    shots.push([860, await page.screenshot()]);
  }
  await browser.close();
} else {
  for (const [size, theme, section, wide] of [["phone", "dark", "discover", 480], ["phone", "light", "studio", 480], ["laptop", "dark", "settings", 900]]) {
    const app = await openAtelier({ look: "2077", theme, size, mode: "full" });
    await offline(app.page);
    await app.call("navigation", "openSection", section);
    await app.page.waitForTimeout(2600);
    if (size === "laptop") await app.page.locator(".nav-tools .icon-btn").first().click();
    await app.page.waitForTimeout(500);
    shots.push([wide, await app.page.screenshot()]);
    if (app.errors.length) console.log(app.errors.join("\n").slice(0, 1500));
    await app.close();
  }
}
const browser = await chromium.launch({ channel: "msedge" });
const sheet = await browser.newPage({ viewport: { width: shots.reduce((sum, [w]) => sum + w + 6, 0), height: 100 } });
await sheet.setContent(`<body style="margin:0;display:flex;gap:6px;align-items:start;background:#777">${shots.map(([w, s]) => `<img style="width:${w}px" src="data:image/png;base64,${s.toString("base64")}">`).join("")}`);
await sheet.waitForTimeout(300);
await writeFile(out, await sheet.screenshot({ fullPage: true }));
await browser.close();
