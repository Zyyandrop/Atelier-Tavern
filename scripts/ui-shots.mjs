import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";

const browserModule = process.env.ATELIER_PLAYWRIGHT_MODULE;
const { chromium } = await import(browserModule ? pathToFileURL(browserModule).href : "playwright-core");
const baseUrl = new URL(process.env.ATELIER_UI_URL || "http://127.0.0.1:5188");
if (!["localhost", "127.0.0.1"].includes(baseUrl.hostname)) {
  throw new Error("The screenshot suite requires an isolated local Atelier dev server.");
}

const output = path.resolve(process.env.ATELIER_UI_SHOTS_DIR || "ui-shots/after");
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

async function checkDiscoverLabels(page, cardName, save) {
  const card = page.locator("article").filter({ has: page.getByRole("heading", { name: cardName, exact: true }) });
  const list = card.locator("[data-discover-card-labels]");
  const priorities = await list.locator("[data-card-label]").evaluateAll(tags => tags.map(tag => tag.dataset.cardLabel));
  assert.deepEqual(priorities, ["rating", "length", "lorebook"]);
  const rest = list.locator("[data-hidden-label-count]");
  const hiddenCount = Number(await rest.getAttribute("data-hidden-label-count"));
  assert.ok(hiddenCount > 0);
  assert.equal(await rest.innerText(), "+" + hiddenCount);
  await save("17-discover-tag-summary");
  await rest.click();
  const details = page.locator("[data-discover-detail-labels]");
  await details.waitFor();
  assert.equal(await details.locator("[data-card-label]").count(), priorities.length + hiddenCount);
  assert.equal(await details.getByText("#归档信件", { exact: true }).count(), 1);
  await page.getByText("已标记 18+", { exact: true }).waitFor();
  await save("18-discover-tag-details");
}

async function checkModelRows(sheet) {
  const options = sheet.locator("[data-model-pill-grid] .model-option");
  assert.ok(await options.count() > 0);
  const rows = await options.evaluateAll(nodes => nodes.map(node => {
    const rects = [...node.children].map(element => element.getBoundingClientRect());
    const [name, note, price] = [...node.children].map(element => getComputedStyle(element));
    const selected = node.getAttribute("aria-pressed") === "true";
    return {
      stacked: rects.length === 3 && rects.every(rect => Math.abs(rect.left - rects[0].left) < 1)
        && rects[0].bottom <= rects[1].top && rects[1].bottom <= rects[2].top,
      textStart: getComputedStyle(node).textAlign === "start",
      heading: name.fontSize === "15px" && name.fontFamily.includes("Noto Serif SC"),
      notes: note.fontSize === "12.5px" && price.fontSize === "12.5px" && note.color === price.color,
      selected,
      accent: selected ? name.color !== note.color : true,
    };
  }));
  assert.ok(rows.every(row => row.stacked && row.textStart && row.heading && row.notes && row.accent));
  assert.equal(rows.filter(row => row.selected).length, 1);
}

async function capture(browser, viewport, theme, manifest) {
  const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion: "reduce",
    isMobile: viewport.width < 600, hasTouch: viewport.width < 600, deviceScaleFactor: 1,
    locale: "zh-CN", timezoneId: "Europe/Berlin" });
  let labelFixture = false;
  try {
    await context.route("**/*", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin !== baseUrl.origin) return route.abort();
      if (requestUrl.pathname === "/api/discover/filter-config") {
        return route.fulfill({ json: {
          minTokens: 400, minFirstMesLength: 60, requireFurryOnly: true, requireLorebookDefault: false,
          blacklist: [], nsfwAvoidList: [], blockNsfw: true,
        } });
      }
      if (requestUrl.pathname === "/api/discover/search") {
        const currentPage = requestUrl.searchParams.get("page") === "2" ? 2 : 1;
        const fullTags = {
          ...catalogCards[0], remoteId: "ui-fixtures/tag-overflow", name: "雨夜回信",
          tags: ["Furry", "剧情", "兽人", "长篇", "归档信件", "海港", "冒险"],
          tokenCount: 6200, lorebookCount: 9,
          safetyReport: { ...catalogCards[0].safetyReport, nsfwFlag: true },
        };
        const items = labelFixture ? [fullTags, ...catalogCards] : currentPage === 2 ? [secondPageCard] : catalogCards;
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
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const folder = path.join(output, `${viewport.width}x${viewport.height}`, theme);
    await mkdir(folder, { recursive: true });
    const byButton = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
    const save = async (scene) => {
      const file = path.join(folder, `${scene}.png`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: file, animations: "disabled" });
      const metrics = await page.evaluate(() => ({
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        textAudit: (() => {
          const displayed = (element, rect) => rect.width > 0 && rect.height > 0
            && rect.right > 0 && rect.left < innerWidth && rect.bottom > 0 && rect.top < innerHeight
            && getComputedStyle(element).visibility === "visible"
            && !element.closest("script, style, svg, [aria-hidden=true]");
          const small = [];
          const emoji = [];
          const symbols = /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u;
          const scan = (element, rect, text) => {
            if (!displayed(element, rect)) return;
            if (parseFloat(getComputedStyle(element).fontSize) < 12) small.push(text.slice(0, 60));
            if (symbols.test(text)) emoji.push(text.slice(0, 60));
          };
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.textContent.trim() || !node.parentElement) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            scan(node.parentElement, range.getBoundingClientRect(), node.textContent.trim());
          }
          document.querySelectorAll("input, textarea, select").forEach(element => {
            const text = element.value || element.placeholder;
            if (text) scan(element, element.getBoundingClientRect(), text);
          });
          return { small, emoji };
        })(),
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
    await page.locator("[data-chat-composer]").getByRole("button", { name: "模型", exact: true }).click();
    const sheet = page.locator("[data-model-picker-sheet]");
    await sheet.waitFor();
    await checkModelRows(sheet);
    await save("06-model-picker");
    await sheet.locator("[data-model-pill-grid] .model-option[aria-pressed=true]").scrollIntoViewIfNeeded();
    await save("16-model-list-detail");
    await sheet.getByRole("button", { name: "关闭", exact: true }).click();
    if (viewport.width < 600) await captureMobileChat(page, save);

    await page.evaluate(async () => {
      const { db } = await import("/src/db/database.ts");
      await db.settings.update("singleton", { contentRating: "18+_intense" });
    });
    labelFixture = true;
    await goHome();
    await byButton("工坊").click();
    await page.getByRole("heading", { name: "雨夜回信", exact: true }).waitFor();
    await checkDiscoverLabels(page, "雨夜回信", save);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const server = process.env.ATELIER_UI_URL ? undefined : await createServer({
  server: {
    host: baseUrl.hostname, port: Number(baseUrl.port), strictPort: true,
    watch: { ignored: ["**/android/**"] },
    fs: { allow: [process.cwd(), realpathSync(path.resolve("node_modules"))] },
  },
});
let browser;
const manifest = [];
try {
  await server?.listen();
  browser = await chromium.launch({
    headless: true,
    ...(process.env.ATELIER_CHROME_PATH ? { executablePath: process.env.ATELIER_CHROME_PATH } : { channel: "chrome" }),
  });
  for (const viewport of viewports) {
    for (const theme of ["light", "dark"]) await capture(browser, viewport, theme, manifest);
  }
  await writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2));
  assert.deepEqual(manifest.filter(scene => scene.horizontalOverflow || scene.textAudit.small.length || scene.textAudit.emoji.length), []);
  console.log("Captured " + manifest.length + " screenshots under " + output);
} finally {
  await browser?.close();
  await server?.close();
}
