// Real light and real wear: the switch, its two sliders, and what they do to 1999 and 2077. Reflections, with a switch
// of their own. The light of the fine edition. And the field above a keyboard.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const step = (name) => console.log("realism:", name);
const vars = (page) => page.evaluate(() => ["--real-light", "--raked", "--worn-desk", "--worn-paper"].map((name) => document.documentElement.style.getPropertyValue(name)));
/** The scene as it is on the screen, small */
const seen = async (page, clip = { x: 170, y: 10, width: 200, height: 150 }) => {
  const png = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
    await image.decode();
    const g = Object.assign(document.createElement("canvas"), { width: 60, height: 45 }).getContext("2d");
    g.drawImage(image, 0, 0, 60, 45);
    return [...g.getImageData(0, 0, 60, 45).data].filter((_, i) => i % 4 !== 3);
  }, png);
};
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

/** Words that lie in the corners of the light, where it is darkest: the lowest contrast of the text colours */
const darkest = (page) => page.evaluate(() => {
  const c = document.querySelector("canvas.cinema"), { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
  const probe = document.body.appendChild(document.createElement("i"));
  // With reduced motion every change of a colour takes a moment, also here
  probe.style.setProperty("transition", "none", "important");
  const rgb = (name) => {
    probe.style.color = `var(${name})`;
    const { color } = getComputedStyle(probe), parts = color.replace("srgb", "").match(/[\d.]+/g).slice(0, 3).map(Number);
    return color.startsWith("color(") ? parts.map((v) => v * 255) : parts;
  };
  const lum = (x) => x.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  let low = 99;
  for (const text of ["--text", "--text-2", "--muted"].map(rgb)) for (const ground of ["--bg", "--surface"].map(rgb)) {
    for (let i = 0; i < data.length; i += 4 * 37) {
      const a = data[i + 3] / 255, [p, q] = [text, ground].map((x) => lum(x.map((v, k) => v * (1 - a) + data[i + k] * a))).sort((x, y) => y - x);
      low = Math.min(low, (p + 0.05) / (q + 0.05));
    }
  }
  probe.remove();
  return low;
});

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
    // The sheets are drawn on the graphics card. The first ones take a while, above all where there is none
    if (name === "1999") await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--worn-paper").includes("url("), null, { timeout: 30_000 });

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
    assert.ok(await darkest(page) >= 4.5, `words can be read in the corners: ${await darkest(page)}`);
    const worn = await show({ on: true, light: 0, wear: 1 });
    assert.ok(apart(off, lit) > 1, `light changes the scene: ${apart(off, lit)}`);
    if (old) assert.ok(apart(off, worn) > 0.5, `wear changes the scene: ${apart(off, worn)}`);
    else assert.ok(apart(off, worn) < 0.5, `everything in 2077 is new: ${apart(off, worn)}`);
    await show({ on: false, light: 1, wear: 1 });
    assert.deepEqual(await vars(page), ["", "", "", ""]);
    assert.equal(await page.locator("canvas.cinema").count(), 0, "no light, nothing over the page");

    step(`${name}: reflections have a switch and a strength of their own`);
    await call("navigation", "openSettings", "look");
    await page.getByRole("switch", { name: "平面反射" }).tap();
    const strength = page.locator(".mirror-slider input[type=range]");
    await strength.fill("1");
    await page.waitForTimeout(400);
    assert.deepEqual(await state("s.settings.realism"), { on: false, light: 1, wear: 1, mirrorOn: true, mirror: 1 });
    await call("navigation", "goBack");
    await call("navigation", "openSection", "chat");
    const plate = async (realism) => { await call("data", "updateSettings", { realism }); await page.waitForTimeout(900); return seen(page, { x: 130, y: 150, width: 200, height: 100 }); };
    const none = await plate({ on: false, light: 1, wear: 1, mirrorOn: false, mirror: 1 });
    const half = await plate({ on: false, light: 1, wear: 1, mirrorOn: true, mirror: 0.4 });
    const full = await plate({ on: false, light: 1, wear: 1, mirrorOn: true, mirror: 1 });
    assert.ok(apart(none, full) > 0.25, `something is mirrored: ${apart(none, full)}`);
    assert.ok(apart(none, half) < apart(none, full), `less with less strength: ${apart(none, half)}, ${apart(none, full)}`);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

/* Without the experimental mode: one slider, for its light, and no word about wear */
async function fine() {
  const { page, state, call, errors, close } = await openAtelier({ look: "premium_default", theme: "dark", reducedMotion: "reduce" });
  await offline(page);
  page.setDefaultTimeout(8000);
  try {
    step("fine edition: light alone");
    await call("navigation", "openSettings", "look");
    assert.equal(await page.getByRole("switch", { name: "平面反射" }).count(), 0);
    await page.getByRole("switch", { name: "真实光影" }).tap();
    assert.equal(await page.locator(".real-sliders input[type=range]").count(), 1);
    await page.waitForTimeout(1300);
    assert.equal(await state("s.settings.realism.on"), true);
    assert.equal(await page.locator("canvas.cinema").count(), 1);
    assert.deepEqual((await vars(page)).slice(1), ["", "", ""]);
    await page.locator(".real-sliders input[type=range]").fill("1");
    await page.waitForTimeout(500);
    assert.ok(await darkest(page) >= 4.5, `words can be read in the corners: ${await darkest(page)}`);
    // It lies over everything and is in nobody's way
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".cinema")).pointerEvents), "none");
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

await Promise.all([look("1999"), look("2077"), fine(), keyboard()]);
console.log("realism ok");
