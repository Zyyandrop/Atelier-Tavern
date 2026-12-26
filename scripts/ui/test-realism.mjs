// Real light and real wear: the switch, its two sliders, and what they do to 1999 and 2077. And the field above a keyboard.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const step = (name) => console.log("realism:", name);
const vars = (page) => page.evaluate(() => ["--real-light", "--raked", "--worn-desk", "--worn-paper"].map((name) => document.documentElement.style.getPropertyValue(name)));
/** The scene as it is on the screen, small */
const seen = async (page) => {
  const png = (await page.screenshot({ clip: { x: 170, y: 10, width: 200, height: 150 } })).toString("base64");
  return page.evaluate(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
    await image.decode();
    const g = Object.assign(document.createElement("canvas"), { width: 60, height: 45 }).getContext("2d");
    g.drawImage(image, 0, 0, 60, 45);
    return [...g.getImageData(0, 0, 60, 45).data].filter((_, i) => i % 4 !== 3);
  }, png);
};
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

async function look(name) {
  const { page, state, call, errors, close } = await openAtelier({ look: name, theme: "dark", reducedMotion: "reduce" });
  await offline(page);
  page.setDefaultTimeout(8000);
  try {
    step(`${name}: off, nothing is added`);
    await page.locator(".stage canvas").waitFor();
    await page.waitForTimeout(1200);
    assert.deepEqual(await vars(page), ["", "", "", ""]);

    step(`${name}: the switch shows two sliders of their own`);
    await call("navigation", "openSettings", "look");
    const real = page.getByRole("switch", { name: "真实光影和真实磨损" });
    assert.equal(await page.locator(".real-sliders").count(), 0);
    await real.tap();
    const sliders = page.locator(".real-sliders input[type=range]");
    assert.equal(await sliders.count(), 2);
    // They open first, the light changes after them
    await page.waitForTimeout(1300);
    assert.equal(await state("s.settings.realism.on"), true);
    const before = await state("s.settings.realism");
    await sliders.nth(0).fill(await sliders.nth(0).getAttribute("max"));
    await page.waitForTimeout(400);
    assert.deepEqual(await state("s.settings.realism"), { ...before, light: 1 }, "light alone");
    await sliders.nth(1).fill(await sliders.nth(1).getAttribute("max"));
    await page.waitForTimeout(700);
    assert.deepEqual(await state("s.settings.realism"), { on: true, light: 1, wear: 1 });

    step(`${name}: what shows`);
    const [light, raked, desk, paper] = await vars(page);
    assert.equal(light, "1");
    const old = name === "1999";
    for (const one of [raked, desk, paper]) assert.equal(one.includes("url("), old, "only 1999 has paper and wear");
    await call("navigation", "goBack");
    await call("navigation", "openSection", "chat");
    const show = async (realism) => {
      await call("data", "updateSettings", { realism });
      await page.waitForTimeout(900);
      return seen(page);
    };
    const off = await show({ on: false, light: 1, wear: 1 });
    const lit = await show({ on: true, light: 1, wear: 0 });
    const worn = await show({ on: true, light: 0, wear: 1 });
    assert.ok(apart(off, lit) > 1, `light changes the scene: ${apart(off, lit)}`);
    if (old) assert.ok(apart(off, worn) > 0.5, `wear changes the scene: ${apart(off, worn)}`);
    else assert.ok(apart(off, worn) < 0.5, `everything in 2077 is new: ${apart(off, worn)}`);
    await show({ on: false, light: 1, wear: 1 });
    assert.deepEqual(await vars(page), ["", "", "", ""]);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

/* A window that gets lower is what a keyboard does to it */
async function keyboard() {
  const { page, call, errors, close } = await openAtelier({ mode: "dev" });
  await offline(page);
  page.setDefaultTimeout(8000);
  try {
    step("a keyboard does not hide the field one types in");
    await call("navigation", "openSettings", "models").catch(() => {});
    await call("navigation", "openSection", "studio");
    await page.locator(".studio-card .row-main").first().tap();
    const fields = page.locator(".main textarea:visible");
    await fields.first().waitFor();
    for (const at of [0, (await fields.count()) - 1]) {
      const field = fields.nth(at);
      await page.setViewportSize({ width: 390, height: 844 });
      await field.scrollIntoViewIfNeeded();
      await field.focus();
      await page.setViewportSize({ width: 390, height: 460 });
      await page.waitForTimeout(900);
      const box = await field.boundingBox();
      assert.ok(box.y < 460 - 60 && box.y + Math.min(box.height, 90) > 40, `field ${at} at ${box.y}, ${box.height} high`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

await Promise.all([look("1999"), look("2077"), keyboard()]);
console.log("realism ok");
