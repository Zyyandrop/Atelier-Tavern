// Pictures painted by a model: ordered, refused, taken for a card and for a chat.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const pictures = process.argv[2]; // a folder, to look at the steps
for (const [look, theme, size] of [["1999", "dark", "phone"], ["2077", "dark", "laptop"]]) {
  const { page, state, call, errors, close } = await openAtelier({ look, theme, size });
  await offline(page);
  const orders = [];
  let refuse = false;
  await page.route("**/api/openrouter/images/models", (r) => r.fulfill({ json: { data: [
    { id: "a/brush", name: "Brush", architecture: { output_modalities: ["image"] }, supported_parameters: { aspect_ratio: {}, input_references: { max: 4 } } },
    { id: "b/words", name: "Words", architecture: { output_modalities: ["text"] } },
    { id: "c/pencil", name: "Pencil", architecture: { output_modalities: ["image"] }, supported_parameters: {} },
  ] } }));
  const painted = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 900, height: 1200 });
    const g = c.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 500, 1200);
    sky.addColorStop(0, "#1d2b45"); sky.addColorStop(0.6, "#b0643c"); sky.addColorStop(1, "#f1c989");
    g.fillStyle = sky; g.fillRect(0, 0, 900, 1200); g.fillStyle = "#fbe9c0"; g.beginPath(); g.arc(620, 420, 120, 0, 7); g.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.route("**/api/openrouter/images", async (r) => {
    orders.push({ ...r.request().postDataJSON(), key: r.request().headers().authorization });
    if (refuse) return r.fulfill({ json: { created: 1, data: [] } });
    await new Promise((done) => setTimeout(done, 1500));
    return r.fulfill({ json: { created: 1, data: [{ b64_json: painted, media_type: "image/png" }], usage: { cost: 0.04 } } });
  });
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).last();
  const look_ = (name) => pictures && page.waitForTimeout(500).then(() => page.screenshot({ path: `${pictures}/${look}-${name}.png` }));
  const blobSize = (id) => page.evaluate(async (id) => (await (await import("/src/db/database.ts")).db.assets.get(id))?.blob.size, id);
  try {
    // Without a connection to OpenRouter the way to one is shown
    await call("navigation", "openStudio", "c-fox");
    await page.locator(".studio-picture-button").first().click();
    await look_("ways");
    await button("让 AI 画").click();
    await button("去添加连接").waitFor();
    await page.keyboard.press("Escape");
    await page.evaluate(async () => {
      const { db } = await import("/src/db/database.ts");
      const { reloadAll } = await import("/src/state/data.ts");
      for (const p of await db.apiPresets.toArray()) await db.apiPresets.put({ ...p, providerId: "openrouter" });
      await reloadAll();
    });

    const before = await state("s.cards.find(c => c.id === 'c-fox').avatarAssetId");
    await button("让 AI 画").click();
    await button("开始画").click();
    await page.locator(".paint-paper.is-painting").waitFor();
    await look_("painting");
    await button("用这张").waitFor();
    assert.equal(await state("s.cards.find(c => c.id === 'c-fox').avatarAssetId"), before, "nothing is replaced before it is taken");
    assert.equal(orders[0].model, "a/brush");
    assert.equal(orders[0].aspect_ratio, "3:4");
    assert.equal(orders[0].key, "Bearer sk-fake");
    assert.match(orders[0].prompt, /狐狸邮差[\s\S]*No nudity and nothing sexual/);
    assert.equal(orders[0].input_references, undefined);
    await page.getByRole("switch", { name: "照着现在这张改" }).click();
    await page.getByRole("switch", { name: "也用作聊天背景" }).click();
    await look_("painted");
    await button("再画一张").click();
    await page.locator(".paint-sketches button").nth(1).waitFor();
    assert.match(orders[1].input_references[0].image_url.url, /^data:image\/jpeg;base64,/);
    refuse = true;
    await button("再画一张").click();
    await page.getByText("模型没有交出图片").waitFor();
    refuse = false;
    await button("用这张").click();
    await page.locator("dialog").first().waitFor({ state: "detached" });
    const card = await state("s.cards.find(c => c.id === 'c-fox')");
    assert.notEqual(card.avatarAssetId, before);
    assert.ok((await blobSize(card.avatarAssetId)) > 1000 && (await blobSize(card.backgroundAssetId)) > 1000);

    // In a chat: the face of the card, then a painted place
    await call("sessions", "openSession", "s-bear");
    await button("更多").click();
    await page.getByRole("menuitem", { name: "背景图" }).click();
    await button("用角色图片").click();
    await page.locator(".room-picture").waitFor({ state: "attached" });
    await look_("background");
    await button("让 AI 画").click();
    await button("开始画").click();
    await button("用这张").click({ timeout: 10_000 });
    assert.equal(orders.at(-1).aspect_ratio, size === "phone" ? "9:16" : "16:9");
    await page.waitForTimeout(400);
    await look_("chat");
    assert.deepEqual(errors, []);
    console.log(`paint, ${look} ${size}: ok`);
  } finally {
    await close();
  }
}
