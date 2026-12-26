// The fine edition: colours that can be read, edges that go on in the system bars, no page wider than a small
// phone, the plate and the chosen line that travel, no motion for who wants none, and nothing of it in the others.
import { offline, openAtelier } from "./kit.mjs";

let failed = 0;
const check = (name, ok, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${more}`}`);
};
const LOOK = "premium_default";
/** Waits for an animation of a page change, or of an element, by a part of its name. */
const sees = (page, ...names) => page.evaluate(async (names) => {
  for (let i = 0; i < 90; i++) {
    const now = document.getAnimations().map((a) => `${a.effect?.pseudoElement ?? ""} ${a.animationName ?? ""}`);
    if (names.every((n) => now.some((a) => a.includes(n)))) return true;
    await new Promise(requestAnimationFrame);
  }
  return false;
}, names);

const app = await openAtelier({ look: LOOK, size: "phone" });
const { page, call } = app;
await offline(page);
for (const theme of ["light", "dark"]) {
  await call("navigation", "openSection", "chat");
  await call("data", "updateSettings", { theme });
  await page.waitForTimeout(500);
  const low = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    const light = (name) => {
      probe.style.color = `var(${name})`;
      return getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3)
        .map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    };
    const pairs = ["--text", "--text-2"].flatMap((ink) => ["--bg", "--surface"].map((ground) => [ink, ground, 7]))
      .concat(["--muted", "--accent", "--success", "--warn", "--danger"].flatMap((ink) => ["--bg", "--surface", "--surface-2"].map((ground) => [ink, ground, 4.5])))
      .concat([["--on-cloth", "--cloth-flat", 7], ["--on-cloth-2", "--cloth-flat", 4.5], ["--on-primary", "--primary", 4.5], ["--on-accent", "--accent", 4.5], ["--on-danger", "--danger", 4.5]]);
    const bad = pairs.map(([a, b, least]) => {
      const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
      return [a, b, least, (x + 0.05) / (y + 0.05)];
    }).filter(([, , least, is]) => is < least).map(([a, b, least, is]) => `${a} on ${b}: ${is.toFixed(2)} < ${least}`);
    probe.remove();
    return bad;
  });
  check(`${theme}: prose has a contrast of 7, small text of 4.5`, !low.length, low.join(", "));

  // The bars of a phone carry on with what stands at the edge: compared with the picture itself
  const edges = async () => {
    const shot = (await page.screenshot()).toString("base64");
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
      const g = canvas.getContext("2d");
      g.drawImage(image, 0, 0);
      const mean = (y) => {
        const { data: d } = g.getImageData(0, y, image.width, 6);
        return [0, 1, 2].map((c) => { let sum = 0; for (let i = c; i < d.length; i += 4) sum += d[i]; return (sum * 4) / d.length; });
      };
      const style = getComputedStyle(document.querySelector(".shell"));
      const named = (name) => { const hex = style.getPropertyValue(name).trim(); return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); };
      const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
      return { top: far(mean(0), named("--bar-top")), bottom: far(mean(image.height - 6), named("--bar-bottom")), meta: document.querySelector('meta[name="theme-color"]')?.content, bar: style.getPropertyValue("--bar-top").trim() };
    }, shot);
  };
  const list = await edges();
  check(`${theme}: the bars go on with the list`, list.top <= 6 && list.bottom <= 9 && list.meta === list.bar, JSON.stringify(list));
  await call("sessions", "openSession", "s-fox");
  await page.waitForTimeout(700);
  const room = await edges();
  check(`${theme}: the bars go on with a chat`, room.top <= 6 && room.bottom <= 12 && room.meta === room.bar && room.bar !== list.bar, JSON.stringify(room));
  await page.locator(".room-back").tap();
  await page.waitForTimeout(500);
}

await call("data", "updateSettings", { theme: "light" });
await page.waitForTimeout(500);
check("ribbon and plate are on the last story", await page.locator(".go-on").evaluate((card) => {
  const [plate, sheet] = [card.querySelector(".avatar"), card.querySelector(".go-on-main")].map((el) => el.getBoundingClientRect());
  return plate.width / sheet.width >= 0.39 && card.querySelector(".go-on-label").getBoundingClientRect().bottom > sheet.bottom;
}));
const opened = sees(page, "group(p-plate)", "new(p-board)");
await page.locator(".go-on-main").tap();
check("the plate travels into the head of the chat", await opened);
await page.waitForTimeout(700);
check("the page of a story has its own air", await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--air"), null, { timeout: 5000 }).then(() => true, () => false));
await page.locator(".thread").evaluate((el) => el.scrollTo(0, 0));
check("the foil follows the light", await page.waitForFunction(() => document.querySelector(".room-face").style.getPropertyValue("--light"), null, { timeout: 3000 }).then(() => true, () => false));
const closed = sees(page, "group(p-plate)", "old(p-board)");
await page.locator(".room-back").tap();
check("and back onto its sheet", await closed);
await page.waitForTimeout(600);
await call("sessions", "openSession", "s-fox");
await page.waitForTimeout(700);
const flown = sees(page, "p-land");
const words = await page.locator(".offer-text").nth(1).innerText();
await page.locator(".offer-send").nth(1).tap();
check("the chosen line goes ahead into the turn of the player", await flown);
check("and says the same", (await page.locator(".turn-player").last().innerText()).includes(words));
await app.until("!s.stream");
check("no errors on the page", !app.errors.length, app.errors.join("\n"));
await app.close();

// 320px, long English words, in all three modes
for (const mode of ["simple", "full", "dev"]) {
  const small = await openAtelier({ look: LOOK, size: "small", mode, language: "en" });
  await offline(small.page);
  const wide = [];
  const PAGES = {
    chats: ["navigation", "openSection", "chat"], discover: ["navigation", "openSection", "discover"], shelf: ["navigation", "openSection", "studio"],
    card: ["navigation", "openStudio", "c-fox"], settings: ["navigation", "openSection", "settings"], look: ["navigation", "openSettings", "look"], chat: ["sessions", "openSession", "s-fox"],
  };
  for (const [name, call] of Object.entries(PAGES)) {
    await small.call(...call);
    await small.page.waitForTimeout(450);
    const over = await small.page.evaluate(() => [document.scrollingElement, ...document.querySelectorAll(".main, .side, .page, .thread, .library, .sheet-body")]
      .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map((el) => `${el.className || el.tagName} ${el.scrollWidth}`));
    if (over.length) wide.push(`${name}: ${over}`);
  }
  check(`${mode}: no page is wider than 320px`, !wide.length, wide.join("; "));
  check(`${mode}: no errors`, !small.errors.length, small.errors.join("\n"));
  await small.close();
}

const calm = await openAtelier({ look: LOOK, reducedMotion: "reduce" });
await offline(calm.page);
await calm.call("sessions", "openSession", "s-fox");
await calm.page.waitForTimeout(400);
await calm.page.locator(".thread").evaluate((el) => el.scrollTo(0, 0));
await calm.page.waitForTimeout(200);
check("reduced motion: the foil is still", await calm.page.locator(".room-face").evaluate((el) => !el.style.getPropertyValue("--light")));
await calm.page.locator(".offer-send").first().tap();
await calm.page.waitForTimeout(60);
check("reduced motion: nothing flies", await calm.page.evaluate(() => {
  const rest = document.querySelector(".flown-rest");
  return !document.getAnimations().some((a) => a.animationName === "p-land") && (!rest || getComputedStyle(rest).display === "none");
}));
await calm.close();

for (const look of ["standard", "1999", "2077"]) {
  const other = await openAtelier({ look });
  await other.page.waitForTimeout(300);
  const left = await other.page.evaluate(() => ({ lamp: document.querySelectorAll(".lamp").length, cloth: getComputedStyle(document.documentElement).getPropertyValue("--cloth"), air: document.documentElement.style.getPropertyValue("--air") }));
  check(`${look} has nothing of it`, !left.lamp && !left.cloth && !left.air, JSON.stringify(left));
  await other.close();
}
process.exit(failed ? 1 : 0);
