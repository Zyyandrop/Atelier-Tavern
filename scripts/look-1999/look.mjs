// Three sheets of pictures of the sample page: wide, phone, and strips of the changes.
//   ATELIER_UI_URL=http://127.0.0.1:5188 node scripts/look-1999/look.mjs <folder>
import { writeFile } from "node:fs/promises";
const [folder, only = "123"] = process.argv.slice(2), base = process.env.ATELIER_UI_URL || "http://127.0.0.1:5180";
process.env.ATELIER_UI_URL = `${base}/scripts/look-1999/sample.html`;
const { openAtelier } = await import("../ui/kit.mjs");
const { filmStrip } = await import("../ui/strip.mjs");
const nav = (app, i) => app.page.locator(".nav-item").nth(i).click();
async function shots(options, steps) {
  const app = await openAtelier({ look: "1999", ...options }), taken = [];
  await app.page.waitForTimeout(1200);
  for (const step of steps) { await step(app); await app.page.waitForTimeout(1300); taken.push((await app.page.screenshot()).toString("base64")); }
  if (app.errors.length) console.log([...new Set(app.errors)].join("\n").slice(0, 1500));
  return { app, taken };
}
async function wall(app, name, images, columns, width) {
  const page = await app.page.context().newPage();
  await page.setViewportSize({ width, height: 100 });
  await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},1fr);gap:4px;background:#777">${images.map((s) => `<img style="width:100%" src="data:image/png;base64,${s}">`).join("")}`);
  await page.waitForTimeout(300);
  await writeFile(`${folder}/${name}.png`, await page.screenshot({ fullPage: true }));
}
if (only.includes("1")) {
  const a = await shots({ size: "laptop", theme: "dark" }, [() => {}, (x) => nav(x, 3)]); await a.app.close();
  const b = await shots({ size: "laptop", theme: "light", language: "en" }, [() => {}, (x) => nav(x, 1)]);
  await wall(b.app, "wide", [...a.taken, ...b.taken], 2, 2000); await b.app.close();
}
if (only.includes("2")) {
  const row = (x) => x.page.locator(".side .row-main").first().click(), sheet = (x) => x.page.locator(".main .btn-primary").first().click();
  const a = await shots({ size: "phone", theme: "dark" }, [() => {}, row, async (x) => { await x.page.locator(".room-head .icon-btn").first().click(); await x.page.waitForTimeout(700); await nav(x, 2); await x.page.waitForTimeout(900); await row(x); }, sheet]); await a.app.close();
  const b = await shots({ size: "phone", theme: "light" }, [(x) => nav(x, 1), row]);
  await wall(b.app, "phone", [...a.taken, ...b.taken], 6, 2000); await b.app.close();
}
if (only.includes("3")) {
  const app = await openAtelier({ look: "1999", theme: "dark", size: "laptop" }), files = [];
  const { readFile } = await import("node:fs/promises");
  await app.page.waitForTimeout(3000);
  for (const [k, to] of [[0, 1], [1, 0]]) { const f = `${folder}/strip${k}.png`; await filmStrip(app.page, f, [40, 120, 200, 300, 420, 560, 680], () => nav(app, to)); files.push((await readFile(f)).toString("base64")); await app.page.waitForTimeout(1500); }
  await wall(app, "strips", files, 1, 2200); await app.close();
}
