// The room, used as a person would: read, send, choose, rewrite, edit, let it write on.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const idle = "!s.stream";
const settledReply = "!s.stream && s.messages.at(-1).role === 'assistant'";
const gap = (page) => page.locator(".thread").evaluate((t) => t.scrollHeight - t.clientHeight - t.scrollTop);
const field = (page) => page.locator(".composer-text");
const button = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const step = (name) => process.argv.includes("-v") && console.log(name);

/* Everything on, wide, with a keyboard */
async function wide() {
  const { page, state, until, call, errors, close } = await openAtelier({ size: "laptop", mode: "full" });
  await offline(page);
  page.setDefaultTimeout(8000);
  const last = (read) => state(`(m => ${read})(s.messages.at(-1))`);
  try {
    step("reading");
    await page.evaluate(async () => (await import("/src/state/store.ts")).setState({ activeSessionId: null, messages: [] }));
    await page.locator(".none-recent .btn-primary").click();
    await page.locator(".turn").nth(4).waitFor();
    assert.ok((await gap(page)) < 3, "a chat opens at its end");
    assert.equal(await page.locator(".offer").count(), 3);

    step("sending; Enter while composing does not send");
    await field(page).fill("我扶住相框。");
    await field(page).dispatchEvent("keydown", { key: "Enter", keyCode: 229, isComposing: true, bubbles: true });
    assert.equal(await state("s.messages.length"), 5);
    await field(page).press("Enter");
    await until(`s.messages.length === 7 && ${settledReply}`);
    assert.equal(await state("s.composer"), "");

    step("an offered action goes into the field, or is sent");
    await page.locator(".offer-take").first().waitFor();
    await page.locator(".offer-take").first().click();
    assert.ok((await field(page).inputValue()).length > 3);
    await field(page).fill("");
    const choice = (await page.locator(".offer-send span:last-child").nth(1).textContent()).trim();
    await page.locator(".offer-send").nth(1).click();
    await until(`s.messages.length === 9 && ${settledReply}`);
    assert.equal(await state("s.messages.at(-2).swipes[0].content"), choice);

    step("rewriting and versions");
    await button(page, "重写").click();
    await until(`${idle} && s.messages.at(-1).swipes.length === 2`);
    await button(page, "上一个版本").click();
    await until("s.messages.at(-1).activeSwipeIndex === 0");
    assert.match(await page.locator(".turn.is-last .versions").innerText(), /1\/2/);
    await button(page, "下一个版本").click();
    await until("s.messages.at(-1).activeSwipeIndex === 1");

    step("continuing");
    const length = await last("m.swipes[1].content.length");
    await button(page, "续写").click();
    await until(`${idle} && s.messages.at(-1).swipes[1].content.length > ${length}`);

    step("editing");
    await page.locator(".turn.is-last .turn-tools").getByRole("button", { name: "编辑", exact: true }).click();
    await page.locator(".turn-editor textarea").fill("改过的一段。");
    await button(page, "保存").click();
    await page.locator(".turn.is-last .prose", { hasText: "改过的一段。" }).waitFor();

    step("drafting, and the notes back");
    await field(page).fill("问灯塔的事");
    await button(page, "代写").click();
    await until("!s.stream && s.composer.includes('灯塔') && s.composer !== '问灯塔的事'");
    await button(page, "撤回").click();
    assert.equal(await field(page).inputValue(), "问灯塔的事");
    await field(page).fill("");

    step("the page stands still for whoever reads further up");
    await field(page).fill("慢慢讲。");
    await field(page).press("Enter");
    await until("s.stream && s.stream.text.length > 20");
    assert.ok((await gap(page)) < 200, "the growing reply is followed");
    await page.locator(".thread").hover();
    await page.mouse.wheel(0, -900);
    await page.locator(".to-end").waitFor();
    const top = await page.locator(".thread").evaluate((t) => t.scrollTop);
    await page.waitForTimeout(500);
    assert.ok(Math.abs((await page.locator(".thread").evaluate((t) => t.scrollTop)) - top) < 3, "nothing moves by itself");
    await page.locator(".to-end").click();
    await button(page, "停止").click();
    await until(idle);

    step("the autopilot explains itself first, counts down and waits for whoever types");
    await page.getByRole("switch", { name: "自动续写" }).click();
    assert.equal(await state("s.autopilot.on"), false);
    await page.getByText("不替我说话，只往下讲").click();
    await button(page, "开始").click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await until("s.autopilot.phase === 'countdown' && s.autopilot.nextAt");
    assert.match(await page.locator(".autopilot").innerText(), /秒后接着往下讲[\s\S]*第 1 轮/);
    await field(page).fill("等");
    assert.equal(await state("s.autopilot.pausedFor"), "typing");
    await field(page).fill("");
    await button(page, "接着写").click();
    const count = await state("s.messages.length");
    await button(page, "现在就写").click();
    await until(`s.messages.length > ${count} && !s.stream`);
    await button(page, "关掉自动续写").click();
    await page.locator(".autopilot").waitFor({ state: "detached" });

    step("an error says what to do");
    await field(page).fill("错误");
    await field(page).press("Enter");
    await page.locator(".trouble").waitFor();
    assert.match(await page.locator(".trouble").innerText(), /重试[\s\S]*换个模型/);
    await button(page, "关掉提示").click();

    step("the windows of the menu");
    for (const [item, content] of [["存档", ".save-new"], ["费用", ".cost-total"], ["背景图", ".picture-pick"]]) {
      await button(page, "更多").click();
      await page.getByRole("menuitem", { name: item }).click();
      await page.locator(`dialog ${content}`).waitFor();
      await page.keyboard.press("Escape");
      await page.locator("dialog").waitFor({ state: "detached" });
    }
    await page.locator(".composer-steer").click();
    await page.locator("dialog textarea").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({ state: "detached" });

    step("searching");
    await page.locator(".room-head").getByRole("button", { name: "搜索", exact: true }).click();
    await page.keyboard.type("雾灯号");
    await page.locator(".room-search-count", { hasText: "1/" }).waitFor();
    await page.keyboard.press("Escape");

    step("a group: whoever is chosen speaks");
    await call("sessions", "openSession", "s-group");
    await page.locator(".speaker", { hasText: "守灯的老狼" }).click();
    const spoken = await state("s.messages.length");
    await button(page, "请守灯的老狼说话").click();
    await until(`!s.stream && s.messages.length > ${spoken}`);
    assert.equal(await last("m.speakerCardId"), "c-wolf");

    step("600 messages");
    await page.evaluate(async () => {
      const { db } = await import("/src/db/database.ts");
      const from = await db.messages.where("sessionId").equals("s-bear").sortBy("seq");
      const rows = Array.from({ length: 600 }, (_, i) => ({ ...from[i % from.length], id: `long-${i}`, seq: i }));
      await db.messages.where("sessionId").equals("s-bear").delete();
      await db.messages.bulkPut(rows);
    });
    await call("sessions", "openSession", "s-bear");
    await page.locator('[data-turn="long-599"]').waitFor();
    assert.ok((await gap(page)) < 3, "a long chat opens at its end");
    await page.waitForFunction(() => document.querySelectorAll(".turn").length === 600, null, { timeout: 20_000 });
    assert.ok((await gap(page)) < 3, "older turns come in above without moving the page");
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

/* A phone in full: the thread keeps its place, and the autopilot leaves room to read */
async function phone() {
  const { page, state, until, call, errors, close } = await openAtelier({ size: "phone", mode: "full" });
  await offline(page);
  page.setDefaultTimeout(8000);
  try {
    step("phone: after editing the page stands where it stood");
    await call("sessions", "openSession", "s-fox");
    await page.locator(".turn").nth(4).waitFor();
    await page.locator(".turn.is-last .turn-tools").getByRole("button", { name: "编辑", exact: true }).tap();
    await page.locator(".turn-editor").waitFor();
    await page.locator(".thread").evaluate((t) => (t.scrollTop -= 500));
    await page.waitForTimeout(200);
    assert.equal(await page.locator(".to-end").count(), 0, "nothing lies over the buttons of the field");
    await button(page, "取消").tap();
    await page.locator(".turn-editor").waitFor({ state: "detached" });
    assert.ok((await gap(page)) < 3, "at the end before, at the end afterwards");

    step("phone: nothing comes and goes under one's own line");
    await page.evaluate(() => {
      window.seen = [];
      const look = () => {
        for (const e of document.querySelectorAll(".unanswered, .turn-player .turn-tools")) window.seen.push(e.className);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.locator(".offer-send").first().tap();
    await until(`s.messages.length === 7 && ${settledReply}`);
    assert.deepEqual(await page.evaluate(() => [...new Set(window.seen)]), []);

    step("phone: the autopilot begins at the end, says why it waits, and folds the field");
    await page.locator(".thread").evaluate((t) => (t.scrollTop = 0));
    await page.locator(".to-end").waitFor();
    await page.getByRole("switch", { name: "自动续写" }).tap();
    await page.getByText("不替我说话，只往下讲").tap();
    await button(page, "开始").tap();
    await until("s.autopilot.nextAt", 4000);
    await page.waitForFunction(() => !document.querySelector("[data-leaving]"));
    assert.equal(await page.locator(".composer-row").isVisible(), false);
    await page.locator(".thread").evaluate((t) => (t.scrollTop -= 900));
    await button(page, "你在看前面的内容，回到最新就继续").tap();
    await until("s.autopilot.nextAt", 4000);
    await button(page, "现在就写").tap();
    await until("s.stream");
    await page.locator(".autopilot").getByRole("button", { name: "停止" }).tap();
    await until("!s.stream && s.autopilot.phase === 'paused'");
    assert.equal(await page.locator(".composer-row").isVisible(), true);

    step("phone: the world speaks as the narrator");
    await call("sessions", "openSession", "s-group");
    await page.locator(".speaker", { hasText: "旁白" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

/* A phone: few things, reached by touch */
async function touch(mode) {
  const { page, state, until, call, errors, close } = await openAtelier({ size: mode === "simple" ? "small" : "phone", mode });
  await offline(page);
  page.setDefaultTimeout(8000);
  try {
    step(mode);
    await call("sessions", "openSession", "s-fox");
    await page.locator(".turn").nth(4).waitFor();
    assert.equal(await page.locator(".composer-steer").count(), mode === "dev" ? 1 : 0);
    assert.equal(await page.locator(".turn-name .figure").count() > 0, mode === "dev", "floor numbers");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, "nothing sticks out");
    const lines = await page.locator(".turn.is-last .turn-tools > *").evaluateAll((all) => new Set(all.map((e) => e.offsetTop)).size);
    assert.equal(lines, 1, "the tools stand on one line");
    const eight = await page.locator(".room-title").evaluate((e) => e.clientWidth / parseFloat(getComputedStyle(e.querySelector("h1")).fontSize));
    assert.ok(eight >= 9, `room for a long name: ${eight}`);

    // Enter breaks the line here
    await field(page).tap();
    await page.keyboard.type("一");
    await page.keyboard.press("Enter");
    assert.equal(await state("s.composer"), "一\n");
    await field(page).fill("我点点头。");
    await button(page, "发送").tap();
    await until(`s.messages.length === 7 && ${settledReply}`);

    // A tap on a turn brings its tools; its menu has what the mode allows
    const turn = page.locator(".turn-player").last();
    await turn.locator(".prose").tap();
    await turn.locator(".turn-tools").waitFor();
    await turn.locator(".turn-tools").getByRole("button", { name: "更多操作" }).tap();
    await page.getByRole("menuitem", { name: "删除这一条" }).waitFor();
    assert.equal(await page.getByRole("menuitem", { name: "从这里开分支" }).count(), mode === "dev" ? 1 : 0);
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

// Most of the time goes by while the model writes, so the rooms are used side by side.
await Promise.all([wide(), (async () => {
  await phone();
  await touch("simple");
  await touch("dev");
})()]);
console.log("chat: ok");
