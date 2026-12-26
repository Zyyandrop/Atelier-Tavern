// The turning leaf at exact moments: its animations are held and set, the scene goes on by itself.
//   ATELIER_UI_URL=…/scripts/look-1999/sample.html node scripts/look-1999/leaf.mjs out.png
import { openAtelier } from "../ui/kit.mjs";
const app = await openAtelier({ look: "1999", theme: "light", size: "laptop" }), { page } = app, shots = [];
await page.waitForTimeout(1500);
for (const [to, times] of [[1, [60, 130, 220, 340]], [0, [60, 130, 220, 340]]]) {
  const found = await page.evaluate(async (i) => {
    const start = document.startViewTransition.bind(document);
    let ready;
    document.startViewTransition = (f) => { const t = start(f); ready = t.ready.then(() => "ready", (e) => String(e)); return t; };
    document.querySelectorAll(".nav-item")[i].click();
    const how = await ready;
    document.startViewTransition = start;
    window.held = document.getAnimations().filter((a) => a.effect?.pseudoElement?.startsWith("::view-transition"));
    window.held.forEach((a) => a.pause());
    return [how, ...window.held.map((a) => `${a.effect.pseudoElement.slice(17)}:${a.animationName}`)];
  }, to);
  console.log(found.join("  "));
  for (const time of times) {
    await page.evaluate((t) => { window.held.forEach((a) => { a.currentTime = t; }); }, time);
    shots.push((await page.screenshot()).toString("base64"));
  }
  await page.evaluate(() => window.held.forEach((a) => a.finish()));
  await page.waitForTimeout(1200);
}
const sheet = await page.context().newPage();
await sheet.setViewportSize({ width: 2000, height: 700 });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,1fr);gap:4px;background:#777">${shots.map((s) => `<img style="width:100%" src="data:image/png;base64,${s}">`).join("")}`);
await sheet.waitForTimeout(300);
await sheet.screenshot({ path: process.argv[2], fullPage: true });
await app.close();
