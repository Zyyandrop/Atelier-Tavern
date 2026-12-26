// The look 2077: colours that can be read, the scene, page changes, no motion for who wants none.
import { offline, openAtelier } from "./kit.mjs";

let failed = 0;
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${more}`}`);
};
const app = await openAtelier({ look: "2077", theme: "dark", size: "phone" });
const { page } = app;
await offline(page);
for (const theme of ["dark", "light"]) {
  await app.call("data", "updateSettings", { theme });
  await page.waitForTimeout(200);
  const { low, bar } = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const colour = (name) => style.getPropertyValue(name).trim();
    const light = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => {
      const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return sum + w * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
    const ratio = (a, b) => { const [x, y] = [light(colour(a)), light(colour(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const pairs = ["--text", "--text-2", "--muted", "--accent", "--success", "--warn", "--danger"]
      .flatMap((text) => ["--bg", "--surface", "--surface-2"].map((ground) => [text, ground]))
      .concat([["--on-primary", "--primary"], ["--on-accent", "--accent"], ["--on-danger", "--danger"]]);
    return { low: pairs.filter(([a, b]) => ratio(a, b) < 4.5).map(([a, b]) => `${a} on ${b}: ${ratio(a, b).toFixed(2)}`), bar: colour("--bar-top") === colour("--bg") };
  });
  check(`${theme}: text has a contrast of 4.5`, !low.length, low.join(", "));
  check(`${theme}: page and system bar have one colour`, bar);
}
// A slow machine draws it smaller, but never not at all.
check("the city is drawn", (await page.locator(".backdrop .city").evaluate((c) => c.width)) > 300 && (await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 170 } })).length > 20_000);
check("the projector is drawn", (await page.locator(".scene canvas").evaluate((c) => c.width)) > 200);
await page.locator(".nav-item").nth(2).click();
check("the yellow sign turns into the next one", await page.evaluate(async () => {
  for (let i = 0; i < 60; i++) {
    const parts = document.getAnimations().map((a) => a.effect?.pseudoElement);
    if (parts.includes("::view-transition-old(n-sign)") && parts.includes("::view-transition-new(n-sign)")) return true;
    await new Promise(requestAnimationFrame);
  }
  return false;
}));
for (const at of [3, 0, 1]) await page.locator(".nav-item").nth(at).click();
await page.waitForTimeout(1500);
check("quick taps end at the last one", (await app.state("s.section")) === "discover" && (await page.locator(".scene").getAttribute("data-section")) === "discover");
check("nothing is left of the change", await page.evaluate(() => !document.documentElement.dataset.move && document.documentElement.dataset.came === undefined));
check("no errors", !app.errors.length, app.errors.join("\n"));
await app.close();

/** The parts of the page change that begins with a tap on `what`, by the names of what is there before and after */
async function partsOf(size, what, before) {
  const { page, close, call, errors } = await openAtelier({ look: "2077", theme: "dark", size });
  await before?.(call);
  await page.waitForTimeout(1200);
  const parts = await page.evaluate(async (what) => {
    const button = document.querySelector(what);
    button.focus();
    button.click();
    for (let i = 0; i < 120; i++) {
      const parts = document.getAnimations().map((a) => a.effect?.pseudoElement ?? "").filter((name) => name.startsWith("::view-transition"));
      if (parts.length) return [...new Set(parts)];
      await new Promise(requestAnimationFrame);
    }
    return [];
  }, what);
  await close();
  return { both: (name) => parts.includes(`::view-transition-old(${name})`) && parts.includes(`::view-transition-new(${name})`), errors, parts };
}
const into = await partsOf("phone", ".go-on-main");
check("phone: portrait, name and sign travel into the room", ["n-who", "n-name", "n-sign"].every(into.both), into.parts.join(" "));
const bench = await partsOf("laptop", ".room-head .icon-btn[aria-pressed]", (call) => call("sessions", "openSession", "s-fox"));
check("laptop: the workbench slides in", bench.parts.includes("::view-transition-new(bench)"), bench.parts.join(" "));

// Hooks that shared parts have for this look alone
for (const look of ["2077", "premium_default"]) {
  const mine = look === "2077";
  const { page, close, call } = await openAtelier({ look, theme: "light", size: "phone" });
  if (mine) {
    // The key for more hangs below its plate, close to the row under it
    await page.waitForTimeout(1200);
    const more = page.locator(".go-on .chat-more");
    const box = await more.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    check("the key for more of the first chat can be tapped", await page.locator("dialog[open]").waitFor({ timeout: 3000 }).then(() => true, () => false));
    await page.keyboard.press("Escape");
  }
  await call("sessions", "openSession", "s-fox");
  await page.waitForTimeout(900);
  const homes = await page.evaluate(async () => {
    document.querySelectorAll(".offer-send")[1].click();
    for (let i = 0; i < 120; i++) {
      const copies = [...document.querySelectorAll(".flown-rest")];
      if (copies.length) return copies.map((copy) => !!copy.closest(".turn-player"));
      await new Promise(requestAnimationFrame);
    }
    return [];
  });
  check(`${look}: the choices that close lie ${mine ? "under the plate that flies" : "over the page"}`, homes.length > 0 && homes.every((inTurn) => inTurn === mine), homes.join(" "));
  await call("navigation", "openWorkbench", "regex");
  const line = page.locator(".regex-what").first();
  await line.waitFor({ state: "attached" });
  check(`${look}: a rule ${mine ? "shows" : "does not show"} what it does`, (await line.isVisible()) === mine);
  await close();
}

const still = await openAtelier({ look: "2077", size: "phone", reducedMotion: "reduce" });
await still.page.locator(".nav-item").nth(3).click();
check("without motion the change is immediate", await still.page.evaluate(() => !document.documentElement.dataset.move && document.querySelector(".scene").dataset.section === "settings"));
check("no errors without motion", !still.errors.length, still.errors.join("\n"));
await still.close();
process.exit(failed ? 1 : 0);
