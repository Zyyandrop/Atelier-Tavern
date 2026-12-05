import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const origin = "http://127.0.0.1:5179";
const output = path.resolve(process.env.ATELIER_UI_SHOTS_DIR || "ui-shots/phase4");

function fixtureApi(req, res, next) {
  if (!req.url?.startsWith("/api/")) return next();
  if (req.url === "/api/proxy" && req.method === "POST") {
    req.resume();
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
    const text = "灯光从指缝间漏出去，邮差挪过地图，两颗石子的影子落在了纸上。";
    res.write("data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n\n");
    const end = setTimeout(() => res.end("data: [DONE]\n\n"), 8000);
    res.once("close", () => clearTimeout(end));
    return;
  }
  res.writeHead(503, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Local reading fixture" }));
}

const dialogue = [
  ["assistant", "雨从傍晚起就没有停过。海雾沿着石阶慢慢涌进来，港口那盏灯亮着，却照不到停船的地方。狐狸邮差把门闩拨开一格，将湿透的信夹在两张旧报纸中间。纸上只有一行没有干透的字：等渡船第三次鸣铃，再把地图翻过来。屋里静了一会儿，壁炉里的木头轻轻裂开。\n\n***\n\n他拨了拨窗边的风铃。杯口的热气升起来，像一条很细的路。\n\n> 风停的时候，才能听见渡口另一头的铃声。"],
  ["user", "我把信放在窗边，问他认不认识信封上的船名。我也记得昨晚的钟声，就把这件事讲给他听。"],
  ["assistant", "邮差用袖口擦掉窗台的水珠，把信翻过来。那枚蓝色邮戳已经模糊，只剩一条短短的波浪线。\n\n「雾灯号。它末班船的铃声，你听见了吗？」\n\n<hidden_state>地点：海雾邮局\n时间：入夜\n灯油：余半盏\n渡口水位：正在下降</hidden_state>"],
  ["user", "我扶住相框，示意他把后面的纸抽出来。"],
  ["assistant", "那是一张很小的地图，折痕正好穿过邮局。画地图的人在堤岸上画了两颗石子，又用绿色的墨水写了一句：潮水退后再出门。\n\n行动选项：\n1. 提灯沿堤岸寻找那两颗石子\n2. 把地图转向灯光，查看纸背的压痕\n3. 留在屋里，等渡船再次鸣铃"],
];

async function seed(page, theme) {
  await page.evaluate(async ({ dialogue, theme }) => {
    const { db } = await import("/src/db/database.ts");
    const until = Date.now() + 5000;
    let settings = await db.settings.get("singleton");
    while (!settings && Date.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 50));
      settings = await db.settings.get("singleton");
    }
    if (!settings) throw new Error("Missing local fixture settings");
    const cardId = "reading-card", sessionId = "reading-session", now = Date.now();
    await db.transaction("rw", [db.settings, db.apiPresets, db.cards, db.sessions, db.messages], async () => {
      await db.settings.update("singleton", { theme, smallModelConfig: { ...settings.smallModelConfig, enabled: false } });
      await db.apiPresets.update(settings.activePresetId, { apiKey: "reading-screenshot-fixture", model: "reading-fixture-model" });
      await db.cards.put({
        id: cardId, name: "狐狸邮差", cardKind: "character", species: "fox", tagline: "一间靠海的旧邮局",
        description: "她在渡口边值夜班。", personality: "安静而耐心", scenario: "退潮的渡口",
        firstMes: dialogue[0][1], alternateGreetings: [], mesExample: "", systemPrompt: "", postHistoryInstructions: "",
        responseFormat: "", freeModeRules: "", storylines: [], creatorNotes: "", creator: "排版测试",
        characterVersion: "1.0", tags: ["Furry"], spec: "chara_card_v3", assets: [], createdAt: now, updatedAt: now,
      });
      await db.sessions.put({
        id: sessionId, cardId, personaId: settings.activePersonaId, title: "海雾邮局",
        lastMessagePreview: "潮水退后再出门。", variables: {},
        lorebookState: { stickyRemaining: {}, cooldownRemaining: {} }, createdAt: now, updatedAt: now,
      });
      await db.messages.bulkPut(dialogue.map(([role, content], seq) => ({
        id: "reading-message-" + seq, sessionId, role, seq, activeSwipeIndex: 0, createdAt: now + seq,
        swipes: Array.from({ length: seq === 4 ? 2 : 1 }, (_, idx) => ({
          id: "reading-swipe-" + seq + "-" + idx, content: idx ? content.replace("很小", "发黄") : content,
          createdAt: now + seq,
          ...(seq === 2 ? { thinking: "这是用于检查折叠样式的演示内容。", usage: { promptTokens: 720, completionTokens: 160, totalTokens: 880, costUsd: 0.003 } } : {}),
        })),
      })));
    });
  }, { theme, dialogue });
  await page.reload();
}

async function keyboardCheck(page, editor) {
  await editor.focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    Object.defineProperty(viewport, "height", { configurable: true, value: window.innerHeight - 260 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await page.locator("html[data-composer-keyboard]").waitFor({ state: "attached" });
  assert.ok(await page.locator(".mobile-nav").isHidden());
  assert.ok(await page.locator("[data-chat-composer]").evaluate(el =>
    el.getBoundingClientRect().bottom <= window.innerHeight - 260 + 1));
  await page.evaluate(() => {
    delete window.visualViewport.height;
    window.visualViewport.dispatchEvent(new Event("resize"));
    document.activeElement.blur();
  });
  await page.locator(".mobile-nav").waitFor();
}

async function capture(browser, width, height, theme, manifest) {
  const mobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1,
    colorScheme: theme, reducedMotion: "reduce", locale: "zh-CN",
  });
  const dir = path.join(output, width + "x" + height, theme);
  await mkdir(dir, { recursive: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(7500);

  const save = async name => {
    await page.evaluate(() => document.fonts.ready);
    const file = path.join(dir, name + ".png");
    await page.screenshot({ path: file, animations: "disabled" });
    manifest.push({
      file: path.relative(output, file).split(path.sep).join("/"),
      horizontalOverflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    });
  };
  const chat = () => page.locator("[data-chat-list-item]").filter({ hasText: "海雾邮局" }).click();
  const message = index => page.locator('[data-message-id="reading-message-' + index + '"]');
  const top = item => item.evaluate(el => el.scrollIntoView({ block: "start" }));
  const editor = page.getByRole("textbox", { name: "你的下一步", exact: true });

  try {
    await context.route("**/*", route => new URL(route.request().url()).origin === origin
      || route.request().url().startsWith("blob:") ? route.continue() : route.abort());
    await page.goto(origin);
    await seed(page, theme);
    await chat();
    await message(0).waitFor();
    assert.equal(await message(0).evaluate(el => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
    await message(0).getByRole("separator").waitFor();
    await top(message(0));
    await save("01-long-narrative");
    await top(message(1));
    await save("02-player-reply");

    const status = message(2).getByRole("button", { name: "状态", exact: true });
    assert.equal(await status.getAttribute("aria-expanded"), "false");
    await status.click();
    await message(2).getByText("灯油：余半盏", { exact: false }).waitFor();
    await top(message(2));
    await save("03-status-expanded");
    await top(message(4));
    await message(4).getByRole("button", { name: "提灯沿堤岸寻找那两颗石子", exact: false }).waitFor();
    await save("04-actions");

    const tools = message(4).getByRole("group", { name: "消息操作" });
    if (mobile) {
      await tools.waitFor({ state: "hidden" });
      await message(4).getByRole("button", { name: "更多消息操作" }).click();
    } else {
      await page.mouse.move(1, 1);
      assert.equal(await tools.evaluate(el => getComputedStyle(el).opacity), "0");
      await message(4).locator(".message-heading").hover();
    }
    await tools.waitFor();
    assert.equal(await tools.getByRole("button").count(), 6);
    await message(4).getByTitle("下一个版本").click();
    await message(4).getByText(/一张发黄的地图/).waitFor();
    await save("07-message-tools");
    await message(4).getByTitle("上一个版本").click();
    await tools.getByTitle("编辑").click();
    await message(4).getByRole("button", { name: "取消", exact: true }).click();
    if (mobile) await keyboardCheck(page, editor);

    await editor.fill("我把灯提高了一些。");
    await page.getByRole("button", { name: "发送", exact: true }).click();
    const live = page.locator("[data-live-streaming-card]");
    await live.locator('[data-live="true"]').waitFor();
    assert.equal(await live.locator(".novel-prose > :last-child").evaluate(el =>
      getComputedStyle(el, "::after").animationName), "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.deepEqual(await live.locator(".novel-prose > :last-child").evaluate(el => {
      const style = getComputedStyle(el, "::after");
      return [style.animationName, style.animationDuration];
    }), ["reading-caret", "1s"]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await save("05-streaming");
    await page.getByRole("button", { name: "停止生成", exact: true }).click();
    await live.waitFor({ state: "hidden" });
    await page.getByRole("status").filter({ hasText: "已中止本次生成" })
      .waitFor({ state: "hidden", timeout: 6000 });

    await page.evaluate(async () => {
      const { db } = await import("/src/db/database.ts");
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">' +
        '<rect width="1600" height="1000" fill="#758B87"/><circle cx="1160" cy="275" r="152" fill="#E5C69A"/>' +
        '<path fill="#465B58" d="M0 690L260 285l210 316 230-420 220 395 269-256 411 350v330H0Z"/>' +
        '<path fill="#586F71" d="M0 715q360-110 655 4t945-14v295H0Z"/>' +
        '<path stroke="#C1B89E" stroke-width="9" fill="none" d="M0 812q307-75 639 20t961-11M0 899q307-85 639 17t961-5"/></svg>';
      await db.chatAppearances.put({ sessionId: "reading-session", image: new Blob([svg], { type: "image/svg+xml" }),
        fit: "cover", enabled: true, opacity: 85 });
    });
    const paper = page.locator('[data-chat-background="true"]');
    await paper.waitFor();
    assert.match(await paper.evaluate(el => getComputedStyle(el).backgroundColor), /0\.92/);
    await top(message(2));
    await save("06-chat-background");

    await page.getByRole("button", { name: "阅读设置", exact: true }).click();
    const font = page.getByLabel("正文字体");
    for (const [mode, family] of [["serif", "Noto Serif SC"], ["wenkai", "LXGW WenKai"], ["sans", "PingFang SC"]]) {
      await font.selectOption(mode);
      await page.locator("html[data-prose-font=" + mode + "]").waitFor({ state: "attached" });
      assert.match(await page.getByRole("region", { name: "阅读设置" }).locator(".novel-prose")
        .evaluate(el => getComputedStyle(el).fontFamily), new RegExp(family));
      await save("08-reading-font-" + mode);
    }
    await page.getByLabel("正文字号").selectOption("20");
    await page.getByLabel("正文行宽").selectOption("46");
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--prose-measure") === "46em");
    await page.reload();
    await chat();
    assert.equal(await page.locator("html").getAttribute("data-prose-font"), "sans");
    assert.equal(await message(0).locator(".novel-prose").evaluate(el => getComputedStyle(el).fontSize), "20px");
    await page.getByRole("button", { name: "剧情控制", exact: true }).click();
    const story = page.getByRole("dialog", { name: "剧情控制", exact: true });
    await story.getByRole("button", { name: "关闭", exact: true }).click();
    const ratings = page.getByRole("group", { name: "内容分级", exact: true });
    assert.equal(await ratings.getByRole("button").count(), 4);
    await ratings.getByRole("button", { name: "16+", exact: true }).click();
    await page.locator('[data-chat-rating-bar] button[aria-pressed="true"]').filter({ hasText: "16+" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const server = await createServer({
  plugins: [{ name: "reading-screenshot-fixture", configureServer: instance => { instance.middlewares.use(fixtureApi); } }],
  server: {
    host: "127.0.0.1", port: 5179, strictPort: true,
    fs: { allow: [process.cwd(), realpathSync("node_modules")] },
  },
});
let browser;
const manifest = [];
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const [width, height] of [[390, 844], [1366, 820]]) {
    for (const theme of ["light", "dark"]) await capture(browser, width, height, theme, manifest);
  }
  assert.ok(manifest.every(scene => !scene.horizontalOverflow));
  await writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log("Captured " + manifest.length + " reading screenshots in " + output);
} finally {
  await browser?.close();
  await server.close();
}
