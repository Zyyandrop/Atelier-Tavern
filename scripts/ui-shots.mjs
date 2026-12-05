import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const browserModule = process.env.ATELIER_PLAYWRIGHT_MODULE;
const { chromium } = await import(browserModule ? pathToFileURL(browserModule).href : "playwright-core");
const baseUrl = new URL(process.env.ATELIER_UI_URL || "http://127.0.0.1:5173");
if (!["localhost", "127.0.0.1"].includes(baseUrl.hostname)) {
  throw new Error("The screenshot suite requires an isolated local Atelier dev server.");
}

const output = path.resolve(process.env.ATELIER_UI_SHOTS_DIR || "ui-shots/phase3");
const viewports = [
  { width: 390, height: 844 },
  { width: 1366, height: 820 },
  { width: 1920, height: 1080 },
];
const title = "海雾邮局";
const longCardName = "海雾渡口的守夜邮差";
const dialogue = [
  ["assistant", "雨把渡口的灯晕开了一圈。狐狸邮差从门里探出头，把挂着门铃的绳子往旁边拨了拨。\n\n“进来吧。今晚收不到信的人，都可以先喝一杯热茶。”"],
  ["user", "我把信放在窗边，请他看看信封上的船名。"],
  ["assistant", "他用袖口擦掉窗台的水珠，把信翻过来。那枚蓝色邮戳已经模糊，只剩一条短短的波浪线。\n\n“雾灯号。它末班船的铃声，你听见了吗？”"],
  ["user", "我没有回答，先去看墙上旧的渡船时刻表。"],
  ["assistant", "时刻表的木框被海风吹得有些变形。你顺着日期读下去，每个星期五的最后一班，都被同样的笔迹划掉了。\n\n邮差把灯挪近一点。“等等，这张纸后头还有东西。”"],
  ["user", "我扶住相框，示意他把后面的纸抽出来。"],
  ["assistant", "那是一张很小的地图，折痕正好穿过邮局。画地图的人在堤岸上画了两颗石子，又用绿色的墨水写了一句：潮水退后再出门。"],
  ["user", "我把地图压在茶杯下面，等外面的雨停。"],
];
const catalogCards = ["海雾邮局", "石桥钟表铺", "林间寄宿簿"].map((name, i) => ({
  source: "chub", remoteId: `ui-fixtures/book-${i}`, name, author: "基准样例",
  tagline: "为本地截图编写的虚构角色卡",
  description: "动物旅人沿着旧路走进镇上，打听一封寄往海边的信。",
  firstMesPreview: "夜色渐深，邮局的门仍半开着。",
  tags: ["Furry", "剧情", "兽人"], tokenCount: 3200,
  hasLorebook: true, lorebookCount: 1, firstMesLength: 122, coverUrl: "", likes: 8,
  downloadFormat: "json", safetyReport: { nsfwFlag: false, passedBlacklist: true, passedQualityGate: true },
}));
const secondPageCard = { ...catalogCards[0], remoteId: "ui-fixtures/book-4", name: "暮色灯塔" };

async function seedAppearance(page, theme, includeChat) {
  await page.evaluate(async ({ theme, includeChat, title, dialogue }) => {
    const { db } = await import("/src/db/database.ts");
    const deadline = Date.now() + 5000;
    let settings = await db.settings.get("singleton");
    while (!settings && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      settings = await db.settings.get("singleton");
    }
    if (!settings) throw new Error("Atelier did not initialize the fresh fixture database.");
    await db.settings.update("singleton", { theme, smallModelConfig: { ...settings.smallModelConfig, enabled: false } });
    if (!includeChat) return;

    const now = new Date("2026-11-18T18:24:00Z").getTime();
    const cardId = "ui-fixture-card";
    const sessionId = "ui-fixture-session";
    await db.transaction("rw", [db.cards, db.sessions, db.messages], async () => {
      await db.cards.put({
        id: cardId, name: "狐狸邮差", cardKind: "character", species: "fox",
        tagline: "一间靠海的旧邮局", description: "她在渡口边值夜班。",
        personality: "安静，耐心，记得每一封信。", scenario: "一场迟迟不停的雨。",
        firstMes: dialogue[0][1], alternateGreetings: [], mesExample: "", systemPrompt: "",
        postHistoryInstructions: "", responseFormat: "", freeModeRules: "", storylines: [],
        creatorNotes: "", creator: "基准样例", characterVersion: "1.0", tags: ["Furry"],
        spec: "chara_card_v3", assets: [], englishLosslessCn: false, createdAt: now, updatedAt: now,
      });
      await db.sessions.put({
        id: sessionId, cardId, personaId: settings.activePersonaId, title,
        lastMessagePreview: dialogue.at(-1)[1], variables: {},
        lorebookState: { stickyRemaining: {}, cooldownRemaining: {} }, createdAt: now, updatedAt: now,
      });
      await db.messages.bulkPut(dialogue.map(([role, content], seq) => ({
        id: `ui-fixture-message-${seq}`, sessionId, role, seq: seq + 1, activeSwipeIndex: 0,
        createdAt: now + seq * 60000,
        swipes: [{ id: `ui-fixture-swipe-${seq}`, content, createdAt: now + seq * 60000 }],
      })));
    });
  }, { theme, includeChat, title, dialogue });
  await page.reload();
  await page.locator(`html[data-theme="${theme}"]`).waitFor({ state: "attached" });
}

async function checkMobilePagination(page, save) {
  const pagination = page.locator("[data-pagination-bar]");
  await pagination.scrollIntoViewIfNeeded();
  const next = pagination.getByRole("button", { name: "下一页", exact: true });
  const isClearOfNavigation = () => next.evaluate(button => {
    const area = button.getBoundingClientRect();
    const nav = document.querySelector(".mobile-nav").getBoundingClientRect();
    const hit = document.elementFromPoint(area.x + area.width / 2, area.y + area.height / 2);
    return area.bottom <= nav.top && area.height >= 40 && button.contains(hit);
  });
  assert.ok(await isClearOfNavigation(), "The bottom navigation must leave the page button clickable");
  await save("09-discover-pagination");
  // Simulate the extra height of a device safe area in Chromium.
  const inset = await page.addStyleTag({ content: ".mobile-nav { padding-bottom: 34px; }" });
  await pagination.scrollIntoViewIfNeeded();
  assert.ok(await isClearOfNavigation(), "Growing the navigation for a safe area must still leave paging accessible");
  await next.click();
  await page.getByRole("heading", { name: secondPageCard.name, exact: true }).waitFor();
  await pagination.getByRole("button", { name: "上一页", exact: true }).click();
  await page.getByRole("heading", { name: catalogCards[1].name, exact: true }).waitFor();
  await inset.evaluate(el => el.remove());
}

async function captureMobileChat(page, save) {
  await page.evaluate(async (name) => {
    const { db } = await import("/src/db/database.ts");
    await db.cards.update("ui-fixture-card", { name });
  }, longCardName);
  await page.reload();
  const chatRow = page.locator("[data-chat-list-item]").filter({ hasText: title });
  await chatRow.click();
  await page.getByTitle("返回 AI 聊天列表").click();
  await chatRow.waitFor();
  await save("14-home-chat-list");
  await page.getByTitle("打开侧边菜单").click();
  const sidebarChat = page.locator("aside").filter({ visible: true }).getByText(title, { exact: true });
  await sidebarChat.waitFor();
  await save("15-sidebar-sessions");
  await sidebarChat.click();
  const heading = page.getByRole("heading", { name: longCardName, exact: true });
  await heading.waitFor();
  const fitsTitle = () => heading.evaluate(el => {
    const fontSize = parseFloat(getComputedStyle(el).fontSize);
    return el.clientWidth >= fontSize * 8 && el.scrollWidth <= el.clientWidth;
  });
  assert.ok(await fitsTitle(), "The chat title must display at least eight Chinese characters");
  await save("10-chat-mobile-header");
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  assert.ok(await fitsTitle(), "The chat title must also fit at 320px");
  await save("13-chat-header-320px");
  await page.setViewportSize(viewport);

  const menu = page.getByRole("button", { name: "更多聊天工具", exact: true });
  const tools = page.getByRole("group", { name: "聊天工具", exact: true });
  await tools.waitFor({ state: "hidden" });
  await menu.click();
  await save("11-chat-mobile-tools");
  const cost = tools.locator("[data-session-cost-pill]");
  await cost.click();
  await tools.locator("[data-session-cost-popover]").waitFor();
  assert.ok(await tools.locator("[data-header-topup-pill]").getAttribute("href"));
  await page.keyboard.press("Escape");
  await tools.waitFor({ state: "hidden" });
  assert.equal(await menu.getAttribute("aria-expanded"), "false");

  for (const [trigger, dialog] of [
    ["[data-persona-trigger]", "[data-persona-modal]"],
    ["[data-checkpoint-trigger]", "[data-checkpoint-modal]"],
  ]) {
    await menu.click();
    await tools.locator(trigger).click();
    const panel = page.locator(dialog);
    await panel.waitFor();
    await panel.locator("button:has(svg.lucide-x)").first().click();
    await panel.waitFor({ state: "hidden" });
  }

  for (const name of ["记忆", "工作台"]) {
    await menu.click();
    await tools.getByRole("button", { name, exact: true }).click();
    const inspector = page.getByText("设定与引擎工作台", { exact: true });
    await inspector.waitFor();
    await inspector.locator("..").locator("button:has(svg.lucide-x)").click();
    await inspector.waitFor({ state: "hidden" });
  }

  await menu.click();
  await tools.getByRole("button", { name: "聊天背景", exact: true }).click();
  const background = page.getByRole("dialog", { name: "聊天背景" });
  await background.getByRole("button", { name: "关闭", exact: true }).click();
  await background.waitFor({ state: "hidden" });

  await menu.click();
  await tools.getByRole("button", { name: "英卡中出", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "已开启" }).waitFor();
  await save("12-chat-toast");
  await menu.click();
  await tools.getByRole("button", { name: "英卡中出 · 开", exact: true }).click();
}

async function capture(browser, viewport, theme, manifest) {
  const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion: "reduce",
    isMobile: viewport.width < 600, hasTouch: viewport.width < 600, deviceScaleFactor: 1,
    locale: "zh-CN", timezoneId: "Europe/Berlin" });
  try {
    await context.route("**/*", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin !== baseUrl.origin) return route.abort();
      if (requestUrl.pathname === "/api/discover/search") {
        const currentPage = requestUrl.searchParams.get("page") === "2" ? 2 : 1;
        const items = currentPage === 2 ? [secondPageCard] : catalogCards;
        return route.fulfill({ json: {
          items, total: catalogCards.length + 1, totalPages: 2, currentPage, filteredOutCount: 0,
          sources: [{ source: "chub", label: "Chub.ai", ok: true, count: items.length }],
          filterConfig: { minTokens: 400, minFirstMesLength: 60, requireFurryOnly: true },
        } });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const folder = path.join(output, `${viewport.width}x${viewport.height}`, theme);
    await mkdir(folder, { recursive: true });
    const byButton = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
    const save = async (scene) => {
      const file = path.join(folder, `${scene}.png`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: file, animations: "disabled" });
      const metrics = await page.evaluate(() => ({
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        font: getComputedStyle(document.body).fontFamily,
        accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
      }));
      manifest.push({ file: path.relative(output, file).split(path.sep).join("/"), ...metrics });
    };
    const goHome = async () => {
      await page.reload();
      await page.getByRole("button", { name: viewport.width < 600 ? "设置" : "全局设置与 API 节点" })
        .filter({ visible: true }).first().waitFor();
    };

    await page.goto(baseUrl.href);
    await seedAppearance(page, theme, false);
    await page.getByRole("heading", { name: "还没有开始的故事", exact: true }).waitFor();
    await save("01-home-empty");
    if (viewport.width < 600) {
      await page.locator("button:has(svg.lucide-menu)").filter({ visible: true }).first().click();
      await page.getByText("拖拽导入 PNG · JSON · .charx", { exact: true }).filter({ visible: true }).first().waitFor();
    }
    await save("02-sidebar-open");

    await seedAppearance(page, theme, true);
    await byButton(viewport.width < 600 ? "创作" : "创作站").click();
    await page.getByRole("heading", { name: "长篇剧本与 Furry 创作站" }).waitFor();
    await page.getByText("狐狸邮差", { exact: true }).filter({ visible: true }).first().waitFor();
    await save("03-creator-studio");
    await byButton("工坊").click();
    await page.getByRole("heading", { name: "石桥钟表铺", exact: true }).waitFor();
    await save("04-discover");
    if (viewport.width < 600) await checkMobilePagination(page, save);

    await goHome();
    await byButton(viewport.width < 600 ? "设置" : "全局设置与 API 节点").click();
    await page.getByRole("button", { name: /鉴兽小模型与翻译|筛选与翻译/ }).waitFor();
    await save("05-settings");

    await goHome();
    await byButton(viewport.width < 600 ? "创作" : "创作站").click();
    const studioMore = page.locator("[data-studio-more]");
    if (await studioMore.isVisible()) await studioMore.click();
    await page.locator("[data-open-fb-migrate-btn]").click();
    await page.locator("[data-fb-migrate-modal]").waitFor();
    await save("07-furrybar-migration");

    await goHome();
    await page.getByText(title, { exact: true }).filter({ visible: true }).last().click();
    for (const [, message] of dialogue) {
      await page.locator("p").filter({ hasText: message.split("\n")[0] }).first().waitFor({ state: "attached" });
    }
    await save("08-chat-eight-messages");
    if (viewport.width < 600) await captureMobileChat(page, save);
    const more = page.getByRole("button", { name: "更多聊天工具", exact: true });
    if (await more.isVisible()) await more.click();
    await page.getByTitle("点此打开模型、思考程度与回复长度快捷切换面板").click();
    await page.locator("[data-model-picker-sheet]").waitFor();
    await save("06-model-picker");
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({
  headless: true,
  ...(process.env.ATELIER_CHROME_PATH ? { executablePath: process.env.ATELIER_CHROME_PATH } : { channel: "chrome" }),
});
const manifest = [];
try {
  for (const viewport of viewports) {
    for (const theme of ["light", "dark"]) await capture(browser, viewport, theme, manifest);
  }
  await writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`Captured ${manifest.length} screenshots under ${output}`);
} finally {
  await browser.close();
}
