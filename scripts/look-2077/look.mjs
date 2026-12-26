// Pictures of the scene alone, all things side by side, or a strip of a change.
//   node scripts/look-2077/look.mjs out.png [theme=dark] [w=303] [h=180] [sections=chat,discover] [zoom=2]
//   node scripts/look-2077/look.mjs out.png from=chat to=studio strip=0,60,120,200 [then=settings@200]
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const [out, ...args] = process.argv.slice(2);
const o = Object.fromEntries(args.map((a) => a.split("=")));
const w = Number(o.w ?? 303), h = Number(o.h ?? 180), zoom = Number(o.zoom ?? 2);
const base = process.env.ATELIER_UI_URL || "http://127.0.0.1:5180";
const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: zoom });
const errors = [];
const open = async (section, theme) => {
  const page = await context.newPage();
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/scripts/look-2077/scene.html?w=${w}&h=${h}&theme=${theme}&section=${section}`);
  await page.waitForFunction(() => window.show && document.querySelector("canvas"), undefined, { timeout: 8000 }).catch((e) => { throw new Error(`${e.message}\n${errors.join("\n")}`); });
  return page;
};
const shots = [];
if (o.strip) {
  const page = await open(o.from ?? "chat", o.theme ?? "dark");
  await page.waitForTimeout(2500);
  const [then, when] = (o.then ?? "@").split("@");
  const { filmStrip } = await import("../ui/strip.mjs");
  const times = o.strip.split(",").map(Number);
  await filmStrip(page, out, times, () => page.evaluate(([to, then, when]) => {
    window.show({ section: to });
    if (then) setTimeout(() => window.show({ section: then }), Number(when));
  }, [o.to, then, when]), Number(o.columns ?? 0));
} else {
  for (const theme of (o.theme ?? "dark,light").split(",")) for (const section of (o.sections ?? "chat,discover,studio,settings").split(",")) {
    const page = await open(section, theme);
    await page.waitForTimeout(Number(o.wait ?? 2200));
    shots.push((await page.screenshot()).toString("base64"));
    await page.close();
  }
  const columns = Number(o.columns ?? (w > 500 ? 1 : 2));
  const sheet = await browser.newPage({ viewport: { width: columns * (w * zoom + 6), height: 100 } });
  await sheet.setContent(`<body style="margin:0;display:grid;gap:6px;background:#777;grid-template-columns:repeat(${columns},max-content)">${shots.map((s) => `<img src="data:image/png;base64,${s}">`).join("")}`);
  await sheet.waitForTimeout(200);
  await writeFile(out, await sheet.screenshot({ fullPage: true }));
}
if (errors.length) console.log([...new Set(errors)].join("\n").slice(0, 3000));
await browser.close();
